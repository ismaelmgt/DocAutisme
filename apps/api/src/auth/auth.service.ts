import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { hash, verify } from '@node-rs/argon2';
import { createHash, randomBytes } from 'node:crypto';
import {
  type AuthResponse,
  type AuthTokens,
  PRIVACY_VERSION,
  type AuthUser,
  type EmailChangeInput,
  type LoginInput,
  type AccountIdentityInput,
  type PasswordChangeInput,
  type RegisterInput,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';
import type { AccessTokenPayload } from './jwt-auth.guard';
import { ParentService } from '../parent/parent.service';
import { GoogleOAuthService } from '../calendar/google-oauth.service';
import { AccountDeletionService } from './account-deletion.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly google: GoogleOAuthService,
    private readonly deletion: AccountDeletionService,
  ) {}

  async register(input: RegisterInput, userAgent?: string): Promise<AuthResponse> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw ApiException.emailAlreadyUsed();

    // Le compte et la fiche parent naissent ensemble : un parent sans identité
    // civile ne doit jamais exister en base, même une fraction de seconde.
    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        passwordHash: await hash(input.password),
        displayName: input.displayName,
        phone: input.phone,
        role: input.role,
        acceptedTermsAt: new Date(),
        acceptedTermsVersion: PRIVACY_VERSION,
        ...(input.profile
          ? { parentProfile: { create: ParentService.toRecord(input.profile) } }
          : {}),
      },
    });

    // Une adresse qui a déjà payé retrouve ses droits, même si le compte
    // d'alors a été effacé : c'est de l'argent versé, pas une faveur.
    await this.deletion.reclamer(user.id);

    return { user: await this.toAuthUser(user.id), tokens: await this.issueTokens(user.id, userAgent) };
  }

  async login(input: LoginInput, userAgent?: string): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });

    // Même erreur dans les deux cas : ne pas révéler quels emails ont un compte.
    if (!user?.passwordHash || user.deletedAt) throw ApiException.invalidCredentials();
    if (!(await verify(user.passwordHash, input.password))) throw ApiException.invalidCredentials();

    return { user: await this.toAuthUser(user.id), tokens: await this.issueTokens(user.id, userAgent) };
  }

  async refresh(refreshToken: string, userAgent?: string): Promise<AuthTokens> {
    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date() || stored.user.deletedAt) {
      throw ApiException.unauthenticated('Session expirée, veuillez vous reconnecter');
    }

    // Rotation : le jeton présenté est immédiatement révoqué. Un jeton volé
    // devient inutilisable dès que le porteur légitime en obtient un nouveau.
    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokens(stored.userId, userAgent);
  }

  /**
   * Changement de mot de passe.
   *
   * Toutes les sessions ouvertes sont révoquées, y compris celle qui fait la
   * demande : si le mot de passe change parce qu'il a fuité, laisser vivre les
   * jetons existants viderait l'opération de son sens. L'appareil qui change
   * le mot de passe reçoit une session neuve en échange.
   */
  async changePassword(
    userId: string,
    input: PasswordChangeInput,
    userAgent?: string,
  ): Promise<AuthResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    // Un compte né d'une connexion Google n'a pas de mot de passe. Lui en
    // réclamer un pour en définir un l'enfermerait : il ne pourrait jamais se
    // détacher de Google, faute d'autre moyen d'entrer. Se donner un premier
    // mot de passe est donc permis, et c'est ce geste qui rend le compte
    // autonome.
    if (user.passwordHash) {
      if (!input.currentPassword) {
        throw ApiException.validation('Mot de passe actuel requis', {
          currentPassword: ['Mot de passe actuel requis'],
        });
      }
      if (!(await verify(user.passwordHash, input.currentPassword))) {
        throw ApiException.validation('Mot de passe actuel incorrect', {
          currentPassword: ['Mot de passe incorrect'],
        });
      }
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash: await hash(input.newPassword) },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return {
      user: await this.toAuthUser(userId),
      tokens: await this.issueTokens(userId, userAgent),
    };
  }

  /**
   * Changement d'adresse email.
   *
   * Les sessions ne sont pas révoquées : l'identifiant change, pas le secret.
   * L'adresse redevient non vérifiée — elle devra l'être à nouveau le jour où
   * la vérification par courriel existera.
   */
  async changeEmail(userId: string, input: EmailChangeInput): Promise<AuthUser> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.passwordHash) {
      if (!input.currentPassword) {
        throw ApiException.validation('Mot de passe actuel requis', {
          currentPassword: ['Mot de passe actuel requis'],
        });
      }
      if (!(await verify(user.passwordHash, input.currentPassword))) {
        throw ApiException.validation('Mot de passe actuel incorrect', {
          currentPassword: ['Mot de passe incorrect'],
        });
      }
    }
    if (input.email === user.email) {
      throw ApiException.validation('Cette adresse est déjà la vôtre', {
        email: ['Adresse inchangée'],
      });
    }

    const taken = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (taken) throw ApiException.emailAlreadyUsed();

    await this.prisma.user.update({
      where: { id: userId },
      data: { email: input.email, emailVerifiedAt: null },
    });
    return this.toAuthUser(userId);
  }

  async logout(refreshToken: string): Promise<void> {
    const tokenHash = this.hashToken(refreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async me(userId: string): Promise<AuthUser> {
    return this.toAuthUser(userId);
  }

  /**
   * Nom affiché et téléphone.
   *
   * Rectifier son nom n'est pas un confort : l'article 16 du RGPD ouvre un
   * droit à la correction de toute donnée inexacte, et le nom affiché est vu
   * par les praticiens comme par les familles.
   *
   * Changer de téléphone le rend non vérifié : le code reçu à l'ancien numéro
   * ne dit rien du nouveau.
   */
  async updateIdentity(userId: string, input: AccountIdentityInput): Promise<AuthUser> {
    const actuel = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { phone: true },
    });
    const changeDeNumero = input.phone !== undefined && input.phone !== actuel.phone;

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        displayName: input.displayName,
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(changeDeNumero ? { phoneVerifiedAt: null } : {}),
      },
    });
    return this.toAuthUser(userId);
  }

  // ── Connexion Google ───────────────────────────────────────────────────────

  /**
   * Connexion ou inscription par Google.
   *
   * Trois cas, dans cet ordre :
   *  1. le compte Google est déjà connu — on entre ;
   *  2. l'adresse correspond à un compte existant — on rattache Google à ce
   *     compte plutôt que d'en créer un second. Ce rattachement n'est sûr que
   *     parce que Google a vérifié l'adresse, ce que `verifyIdToken` exige ;
   *  3. personne ne correspond — on crée le compte.
   *
   * Le rôle n'est lu qu'à la création : il ne doit jamais pouvoir changer le
   * rôle d'un compte existant depuis une requête de connexion.
   */
  async signInWithGoogle(
    input: { idToken?: string; code?: string; redirectUri?: string; role?: 'PARENT' | 'PRO' },
    userAgent?: string,
  ): Promise<AuthResponse & { created: boolean }> {
    let idToken = input.idToken;
    if (!idToken) {
      if (!input.code || !input.redirectUri) {
        throw ApiException.validation('Retour Google incomplet');
      }
      const tokens = await this.google.exchangeCode(input.code, input.redirectUri);
      idToken = tokens.idToken;
    }
    if (!idToken) throw ApiException.validation('Google n’a pas communiqué l’identité du compte');

    const identity = await this.google.verifyIdToken(idToken);

    const bySubject = await this.prisma.user.findUnique({ where: { googleSubject: identity.subject } });
    if (bySubject) {
      if (bySubject.deletedAt) throw ApiException.invalidCredentials();
      // L'adresse du compte Google peut changer : on la tient à jour sans
      // toucher à `email`, qui reste l'identité de l'application.
      if (bySubject.googleEmail !== identity.email) {
        await this.prisma.user.update({
          where: { id: bySubject.id },
          data: { googleEmail: identity.email },
        });
      }
      return {
        user: await this.toAuthUser(bySubject.id),
        tokens: await this.issueTokens(bySubject.id, userAgent),
        created: false,
      };
    }

    const byEmail = await this.prisma.user.findUnique({ where: { email: identity.email } });
    if (byEmail) {
      if (byEmail.deletedAt) throw ApiException.invalidCredentials();
      await this.prisma.user.update({
        where: { id: byEmail.id },
        data: { googleSubject: identity.subject, googleEmail: identity.email },
      });
      return {
        user: await this.toAuthUser(byEmail.id),
        tokens: await this.issueTokens(byEmail.id, userAgent),
        created: false,
      };
    }

    const created = await this.prisma.user.create({
      data: {
        email: identity.email,
        // Aucun mot de passe : le compte est de « type Google » tant qu'il ne
        // s'en donne pas un. C'est ce qui l'empêche de délier Google.
        passwordHash: null,
        googleSubject: identity.subject,
        googleEmail: identity.email,
        displayName: identity.displayName ?? identity.email.split('@')[0] ?? 'Utilisateur',
        role: input.role ?? 'PARENT',
        acceptedTermsAt: new Date(),
        acceptedTermsVersion: PRIVACY_VERSION,
        // Google a vérifié l'adresse : la redemander n'apporterait rien.
        emailVerifiedAt: new Date(),
      },
    });

    await this.deletion.reclamer(created.id);

    return {
      user: await this.toAuthUser(created.id),
      tokens: await this.issueTokens(created.id, userAgent),
      created: true,
    };
  }

  /**
   * Ce que l'écran de réglages doit savoir pour n'afficher que des gestes
   * possibles : sans mot de passe, le bouton « Dissocier Google » serait un
   * piège, et il vaut mieux ne pas le montrer que le voir refusé.
   */
  async identity(userId: string): Promise<{
    hasPassword: boolean;
    googleLinked: boolean;
    googleEmail: string | null;
    canUnlinkGoogle: boolean;
  }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { passwordHash: true, googleSubject: true, googleEmail: true },
    });
    const hasPassword = user.passwordHash !== null;
    const googleLinked = user.googleSubject !== null;
    return {
      hasPassword,
      googleLinked,
      googleEmail: user.googleEmail,
      canUnlinkGoogle: googleLinked && hasPassword,
    };
  }

  /** Ajoute la connexion Google à un compte qui existe déjà par mot de passe. */
  async linkGoogleIdentity(userId: string, idToken: string): Promise<{ googleEmail: string }> {
    const identity = await this.google.verifyIdToken(idToken);

    const taken = await this.prisma.user.findUnique({ where: { googleSubject: identity.subject } });
    if (taken && taken.id !== userId) {
      throw ApiException.validation('Ce compte Google est déjà associé à un autre compte.');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { googleSubject: identity.subject, googleEmail: identity.email },
    });
    return { googleEmail: identity.email };
  }

  /**
   * Détache Google de l'identité de connexion.
   *
   * Refusé tant que le compte n'a pas de mot de passe : ce serait la seule
   * porte d'entrée qu'on fermerait de l'intérieur. L'utilisateur doit d'abord
   * s'en donner un — son compte devient alors autonome, et Google redevient un
   * simple confort dont il peut se passer.
   *
   * Sans effet sur l'agenda : ce sont deux liens distincts, et couper l'un ne
   * doit jamais couper l'autre à l'insu de l'utilisateur.
   */
  async unlinkGoogleIdentity(userId: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { passwordHash: true, googleSubject: true },
    });
    if (!user.googleSubject) {
      throw ApiException.validation('Aucun compte Google n’est associé à ce compte.');
    }
    if (!user.passwordHash) {
      throw ApiException.validation(
        'Définissez d’abord un mot de passe : sans lui, vous ne pourriez plus vous connecter.',
      );
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { googleSubject: null, googleEmail: null },
    });
  }

  // ── Interne ────────────────────────────────────────────────────────────────

  private async issueTokens(userId: string, userAgent?: string): Promise<AuthTokens> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });

    const payload: AccessTokenPayload = { sub: user.id, email: user.email, role: user.role };
    // Durée passée en secondes : la variante chaîne ("15m") oblige à dépendre du
    // type `StringValue` de `ms`, pour zéro bénéfice ici.
    const expiresIn = this.parseSeconds(this.config.get<string>('JWT_ACCESS_TTL', '15m'));
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn,
    });

    // Le refresh token est un secret aléatoire opaque, stocké haché : la base
    // seule ne permet pas de forger une session.
    const refreshToken = randomBytes(48).toString('base64url');
    const refreshTtlDays = this.parseDays(this.config.get<string>('JWT_REFRESH_TTL', '30d'));
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: new Date(Date.now() + refreshTtlDays * 86_400_000),
        userAgent: userAgent?.slice(0, 300),
      },
    });

    return { accessToken, refreshToken, expiresIn };
  }

  private async toAuthUser(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { parentProfile: { select: { userId: true } } },
    });

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      phone: user.phone,
      phoneVerified: user.phoneVerifiedAt !== null,
      // Un praticien n'a pas de fiche parent : son parcours est la vérification pro.
      profileComplete: user.role !== 'PARENT' || user.parentProfile !== null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private parseDays(ttl: string): number {
    const match = /^(\d+)d$/.exec(ttl);
    return match?.[1] ? Number(match[1]) : 30;
  }

  private parseSeconds(ttl: string): number {
    const match = /^(\d+)([smhd])$/.exec(ttl);
    if (!match?.[1] || !match[2]) return 900;
    const value = Number(match[1]);
    const factor = { s: 1, m: 60, h: 3600, d: 86_400 }[match[2]] ?? 60;
    return value * factor;
  }
}
