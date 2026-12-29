import { Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Patch, Post, UsePipes } from '@nestjs/common';
import {
  loginSchema,
  phoneCodeRequestSchema,
  phoneCodeVerifySchema,
  refreshSchema,
  emailChangeSchema,
  passwordChangeSchema,
  accountIdentitySchema,
  accountDeletionSchema,
  accountRestoreSchema,
  registerSchema,
  type AuthResponse,
  type AuthTokens,
  type AuthUser,
  type AccountDeletionNoticeDto,
  type LoginInput,
  type RefreshInput,
  type RegisterInput,
} from '@paps/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CurrentUser, Public, Roles, type RequestUser } from '../common/current-user';
import { ApiException } from '../common/api-error';
import { AuthService } from './auth.service';
import { PhoneVerificationService } from './phone-verification.service';
import { AccountDeletionService } from './account-deletion.service';

/**
 * Deux chemins vers la même identité : le mobile obtient directement un jeton
 * d'identité du SDK Google, le web revient avec un code d'autorisation. Le
 * serveur accepte l'un ou l'autre, jamais aucun.
 */
const googleSignInSchema = z
  .object({
    idToken: z.string().min(1).optional(),
    code: z.string().min(1).optional(),
    redirectUri: z.string().url().optional(),
    /** Lu à la création seulement : ne change jamais le rôle d'un compte existant. */
    role: z.enum(['PARENT', 'PRO']).optional(),
  })
  .refine(value => Boolean(value.idToken) || Boolean(value.code && value.redirectUri), {
    message: 'Fournir un jeton d’identité, ou un code et son adresse de retour',
  });

const googleLinkSchema = z.object({ idToken: z.string().min(1) });

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly phoneVerification: PhoneVerificationService,
    private readonly deletion: AccountDeletionService,
  ) {}

  @Public()
  @Post('register')
  @UsePipes(new ZodValidationPipe(registerSchema))
  register(
    @Body() body: RegisterInput,
    @Headers('user-agent') userAgent?: string,
  ): Promise<AuthResponse> {
    return this.auth.register(body, userAgent);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(loginSchema))
  login(@Body() body: LoginInput, @Headers('user-agent') userAgent?: string): Promise<AuthResponse> {
    return this.auth.login(body, userAgent);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(refreshSchema))
  refresh(
    @Body() body: RefreshInput,
    @Headers('user-agent') userAgent?: string,
  ): Promise<AuthTokens> {
    return this.auth.refresh(body.refreshToken, userAgent);
  }

  /**
   * Changement de mot de passe : la réponse porte une session neuve, puisque
   * toutes les précédentes viennent d'être révoquées.
   */
  @Post('password')
  @HttpCode(HttpStatus.OK)
  changePassword(
    @Body(new ZodValidationPipe(passwordChangeSchema))
    body: ReturnType<typeof passwordChangeSchema.parse>,
    @Headers('user-agent') userAgent: string | undefined,
    @CurrentUser() user?: RequestUser,
  ): Promise<AuthResponse> {
    if (!user) throw ApiException.unauthenticated();
    return this.auth.changePassword(user.id, body, userAgent);
  }

  @Post('email')
  @HttpCode(HttpStatus.OK)
  changeEmail(
    @Body(new ZodValidationPipe(emailChangeSchema))
    body: ReturnType<typeof emailChangeSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<AuthUser> {
    if (!user) throw ApiException.unauthenticated();
    return this.auth.changeEmail(user.id, body);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UsePipes(new ZodValidationPipe(refreshSchema))
  async logout(@Body() body: RefreshInput): Promise<void> {
    await this.auth.logout(body.refreshToken);
  }

  /** Renvoie un nouveau code — par exemple si le SMS n'est pas arrivé. */
  @Post('phone/send-code')
  @HttpCode(HttpStatus.OK)
  sendPhoneCode(
    @Body(new ZodValidationPipe(phoneCodeRequestSchema))
    body: ReturnType<typeof phoneCodeRequestSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<{ expiresInSeconds: number }> {
    if (!user) throw ApiException.unauthenticated();
    return this.phoneVerification.sendCode(user.id, body.phone);
  }

  @Post('phone/verify')
  @HttpCode(HttpStatus.OK)
  verifyPhone(
    @Body(new ZodValidationPipe(phoneCodeVerifySchema))
    body: ReturnType<typeof phoneCodeVerifySchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<{ verified: true }> {
    if (!user) throw ApiException.unauthenticated();
    return this.phoneVerification.verify(user.id, body.code);
  }

  @Get('me')
  me(@CurrentUser() user?: RequestUser): Promise<AuthUser> {
    if (!user) throw ApiException.unauthenticated();
    return this.auth.me(user.id);
  }

  /**
   * Rectifier son nom affiché et son téléphone.
   *
   * Droit de rectification (RGPD art. 16) : une donnée inexacte doit pouvoir
   * être corrigée par la personne concernée, sans passer par un support.
   */
  @Patch('me')
  @HttpCode(HttpStatus.OK)
  updateIdentity(
    @Body(new ZodValidationPipe(accountIdentitySchema))
    body: ReturnType<typeof accountIdentitySchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<AuthUser> {
    if (!user) throw ApiException.unauthenticated();
    return this.auth.updateIdentity(user.id, body);
  }

  // ── Suppression de compte ──────────────────────────────────────────────────

  /**
   * Ce que la suppression fera, avant de la faire.
   *
   * Cette route existe pour que l'écran de confirmation dise des faits sur ce
   * compte — combien d'enfants, combien de rendez-vous annulés, quels droits
   * payés reviendront — plutôt qu'un avertissement générique.
   */
  @Get('account/deletion-notice')
  deletionNotice(@CurrentUser() user?: RequestUser): Promise<AccountDeletionNoticeDto> {
    if (!user) throw ApiException.unauthenticated();
    return this.deletion.notice(user.id);
  }

  /** Ferme le compte et arme l'effacement (RGPD art. 17). */
  @Delete('account')
  @HttpCode(HttpStatus.OK)
  deleteAccount(
    @Body(new ZodValidationPipe(accountDeletionSchema))
    body: ReturnType<typeof accountDeletionSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ): Promise<{ effacementLe: string }> {
    if (!user) throw ApiException.unauthenticated();
    return this.deletion.supprimer(user.id, body.confirmEmail, body.password);
  }

  /** Retour avant l'échéance : le compte reprend tel quel. */
  @Public()
  @Post('account/restore')
  @HttpCode(HttpStatus.OK)
  restoreAccount(
    @Body(new ZodValidationPipe(accountRestoreSchema))
    body: ReturnType<typeof accountRestoreSchema.parse>,
  ): Promise<{ restaure: true }> {
    return this.deletion.restaurer(body.email, body.password);
  }

  /**
   * Déclenche l'effacement des comptes dont le délai est écoulé.
   *
   * La purge tourne d'elle-même chaque nuit. Cette route existe pour qu'un
   * administrateur puisse la provoquer — après une panne de l'ordonnanceur, ou
   * pour répondre à une demande d'effacement sans attendre la nuit.
   */
  @Roles('ADMIN')
  @Post('account/purge-due')
  @HttpCode(HttpStatus.OK)
  async purgeDue(): Promise<{ effaces: number }> {
    return { effaces: await this.deletion.purgerEcheances() };
  }

  // ── Google ─────────────────────────────────────────────────────────────────

  /** Connexion ou inscription par Google, selon que le compte existe ou non. */
  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  signInWithGoogle(
    @Body(new ZodValidationPipe(googleSignInSchema))
    body: ReturnType<typeof googleSignInSchema.parse>,
    @Headers('user-agent') userAgent: string | undefined,
  ) {
    return this.auth.signInWithGoogle(body, userAgent);
  }

  /**
   * Moyens de connexion du compte.
   *
   * L'écran de réglages s'en sert pour ne proposer que des gestes possibles :
   * « Dissocier Google » n'a de sens qu'avec un mot de passe défini.
   */
  @Get('identity')
  identity(@CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    return this.auth.identity(user.id);
  }

  /** Ajoute Google à un compte déjà créé par mot de passe. */
  @Post('google/link')
  @HttpCode(HttpStatus.OK)
  linkGoogle(
    @Body(new ZodValidationPipe(googleLinkSchema)) body: { idToken: string },
    @CurrentUser() user?: RequestUser,
  ) {
    if (!user) throw ApiException.unauthenticated();
    return this.auth.linkGoogleIdentity(user.id, body.idToken);
  }

  /** Retire Google des moyens de connexion. Sans effet sur l'agenda. */
  @Delete('google')
  @HttpCode(HttpStatus.OK)
  async unlinkGoogle(@CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    await this.auth.unlinkGoogleIdentity(user.id);
    return this.auth.identity(user.id);
  }
}
