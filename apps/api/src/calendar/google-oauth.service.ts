import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createPublicKey, createVerify, randomBytes, type JsonWebKey } from 'node:crypto';
import { ApiException } from '../common/api-error';

/**
 * Périmètre agenda demandé à Google.
 *
 * `calendar.app.created` ne donne accès qu'aux agendas que l'application a
 * elle-même créés : elle ne peut ni lire ni modifier l'agenda personnel de
 * l'utilisateur. C'est ce qui permet de promettre honnêtement qu'on ne touche
 * qu'à l'agenda « Doc Autiste », et cela allège l'examen de Google, qui juge la
 * demande à l'aune du minimum nécessaire.
 *
 * `GOOGLE_CALENDAR_SCOPE` permet de retomber sur `.../auth/calendar` si la
 * console refusait le périmètre restreint, sans toucher au code.
 */
const DEFAULT_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';

/** Périmètres d'identité : non sensibles, donc sans examen préalable. */
export const SIGN_IN_SCOPES = ['openid', 'email', 'profile'];

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const JWKS_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

export interface GoogleIdentity {
  subject: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
}

export interface GoogleTokens {
  accessToken: string;
  expiresAt: Date;
  refreshToken?: string;
  idToken?: string;
}

interface CachedKey {
  key: ReturnType<typeof createPublicKey>;
  alg: string;
}

@Injectable()
export class GoogleOAuthService {
  private readonly logger = new Logger(GoogleOAuthService.name);
  private keys = new Map<string, CachedKey>();
  private keysFetchedAt = 0;

  constructor(private readonly config: ConfigService) {}

  /**
   * L'intégration est-elle configurée ?
   *
   * Sans identifiants, les écrans doivent masquer Google plutôt que proposer un
   * bouton qui échouera : c'est ce drapeau qui le leur dit.
   */
  get configured(): boolean {
    return Boolean(this.clientId && this.config.get<string>('GOOGLE_CLIENT_SECRET'));
  }

  get calendarScope(): string {
    return this.config.get<string>('GOOGLE_CALENDAR_SCOPE') ?? DEFAULT_CALENDAR_SCOPE;
  }

  private get clientId(): string | undefined {
    return this.config.get<string>('GOOGLE_CLIENT_ID');
  }

  /**
   * Identifiants clients acceptés à la vérification d'un jeton d'identité.
   *
   * iOS, Android et le web ont chacun le leur : un jeton émis pour l'app mobile
   * ne porte pas l'identifiant du client web, et le refuser casserait la
   * connexion sur téléphone.
   */
  private get audiences(): string[] {
    const extra = this.config.get<string>('GOOGLE_CLIENT_IDS') ?? '';
    return [this.clientId, ...extra.split(',')]
      .map(value => value?.trim())
      .filter((value): value is string => Boolean(value));
  }

  private requireCredentials(): { clientId: string; clientSecret: string } {
    const clientId = this.clientId;
    const clientSecret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    if (!clientId || !clientSecret) {
      throw ApiException.validation('La connexion Google n’est pas configurée sur ce serveur');
    }
    return { clientId, clientSecret };
  }

  /** Jeton anti-rejeu du parcours de consentement, à comparer au retour. */
  newState(): string {
    return randomBytes(24).toString('base64url');
  }

  /**
   * Adresse de la page de consentement.
   *
   * `access_type=offline` et `prompt=consent` sont indispensables : sans eux,
   * Google ne délivre un jeton de rafraîchissement qu'à la toute première
   * autorisation, et une reconnexion ultérieure rendrait la synchronisation
   * muette sans aucune erreur visible.
   */
  consentUrl(options: { redirectUri: string; state: string; scopes: string[]; loginHint?: string }): string {
    const { clientId } = this.requireCredentials();
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: options.redirectUri,
      response_type: 'code',
      scope: options.scopes.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state: options.state,
    });
    if (options.loginHint) params.set('login_hint', options.loginHint);
    return `${AUTH_ENDPOINT}?${params.toString()}`;
  }

  async exchangeCode(code: string, redirectUri: string): Promise<GoogleTokens> {
    const { clientId, clientSecret } = this.requireCredentials();
    return this.token({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
    });
  }

  async refreshAccessToken(refreshToken: string): Promise<GoogleTokens> {
    const { clientId, clientSecret } = this.requireCredentials();
    return this.token({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    });
  }

  /**
   * Révocation côté Google, à la dissociation.
   *
   * Ne lève jamais : si Google refuse ou ne répond pas, l'utilisateur a quand
   * même demandé à partir. On efface de notre côté et on le consigne — laisser
   * le lien en place parce qu'un appel distant a échoué serait le pire des
   * deux mondes.
   */
  async revoke(refreshToken: string): Promise<boolean> {
    try {
      const response = await fetch(REVOKE_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: refreshToken }).toString(),
      });
      if (!response.ok) {
        this.logger.warn(`Révocation Google refusée (${response.status})`);
      }
      return response.ok;
    } catch (error) {
      this.logger.warn(`Révocation Google injoignable : ${(error as Error).message}`);
      return false;
    }
  }

  private async token(body: Record<string, string>): Promise<GoogleTokens> {
    const response = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString(),
    });
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      const detail = typeof payload.error_description === 'string' ? payload.error_description : payload.error;
      this.logger.warn(`Échange de jeton Google refusé : ${detail ?? response.status}`);
      throw ApiException.validation('Google a refusé l’autorisation. Réessayez la connexion.');
    }
    const expiresIn = typeof payload.expires_in === 'number' ? payload.expires_in : 3600;
    return {
      accessToken: String(payload.access_token),
      // Une minute de marge : un jeton qui expire pendant l'appel qu'il autorise
      // produit une erreur qu'on ne saurait pas distinguer d'un lien rompu.
      expiresAt: new Date(Date.now() + (expiresIn - 60) * 1000),
      refreshToken: typeof payload.refresh_token === 'string' ? payload.refresh_token : undefined,
      idToken: typeof payload.id_token === 'string' ? payload.id_token : undefined,
    };
  }

  /**
   * Vérifie un jeton d'identité Google et en extrait le compte.
   *
   * La signature est contrôlée contre les clés publiques de Google, pas
   * seulement décodée : un jeton d'identité non vérifié est une chaîne que
   * n'importe qui peut fabriquer, et s'y fier reviendrait à laisser entrer sur
   * simple déclaration.
   */
  async verifyIdToken(idToken: string): Promise<GoogleIdentity> {
    const segments = idToken.split('.');
    const [rawHeader, rawPayload, rawSignature] = segments;
    if (segments.length !== 3 || !rawHeader || !rawPayload || !rawSignature) {
      throw ApiException.unauthenticated('Jeton Google illisible');
    }

    let header: { kid?: string; alg?: string };
    let claims: Record<string, unknown>;
    try {
      header = JSON.parse(Buffer.from(rawHeader, 'base64url').toString('utf8'));
      claims = JSON.parse(Buffer.from(rawPayload, 'base64url').toString('utf8'));
    } catch {
      throw ApiException.unauthenticated('Jeton Google illisible');
    }

    if (header.alg !== 'RS256' || !header.kid) {
      throw ApiException.unauthenticated('Signature Google non reconnue');
    }

    const entry = await this.publicKey(header.kid);
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${rawHeader}.${rawPayload}`);
    verifier.end();
    if (!verifier.verify(entry.key, Buffer.from(rawSignature, 'base64url'))) {
      throw ApiException.unauthenticated('Signature Google invalide');
    }

    if (typeof claims.iss !== 'string' || !ISSUERS.has(claims.iss)) {
      throw ApiException.unauthenticated('Émetteur du jeton Google inattendu');
    }
    const audiences = this.audiences;
    if (audiences.length > 0 && (typeof claims.aud !== 'string' || !audiences.includes(claims.aud))) {
      throw ApiException.unauthenticated('Ce jeton Google vise une autre application');
    }
    const expiry = typeof claims.exp === 'number' ? claims.exp * 1000 : 0;
    if (expiry < Date.now()) {
      throw ApiException.unauthenticated('Jeton Google expiré');
    }

    const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
    if (!email) {
      throw ApiException.unauthenticated('Ce compte Google ne communique pas d’adresse');
    }
    // Google marque à faux les adresses de domaines délégués non confirmées ;
    // les accepter permettrait de prendre le compte d'un tiers par son adresse.
    if (claims.email_verified === false) {
      throw ApiException.unauthenticated('Cette adresse Google n’est pas vérifiée');
    }

    return {
      subject: String(claims.sub),
      email,
      emailVerified: true,
      displayName: typeof claims.name === 'string' ? claims.name : undefined,
    };
  }

  /** Clés publiques de Google, rafraîchies une fois par heure. */
  private async publicKey(kid: string): Promise<CachedKey> {
    const stale = Date.now() - this.keysFetchedAt > 3_600_000;
    if (!stale && this.keys.has(kid)) return this.keys.get(kid)!;

    const response = await fetch(JWKS_ENDPOINT);
    if (!response.ok) {
      throw ApiException.validation('Clés de signature Google momentanément indisponibles');
    }
    const body = (await response.json()) as { keys: (JsonWebKey & { kid: string; alg: string })[] };
    const next = new Map<string, CachedKey>();
    for (const jwk of body.keys ?? []) {
      next.set(jwk.kid, { key: createPublicKey({ key: jwk, format: 'jwk' }), alg: jwk.alg });
    }
    this.keys = next;
    this.keysFetchedAt = Date.now();

    const found = next.get(kid);
    if (!found) throw ApiException.unauthenticated('Clé de signature Google inconnue');
    return found;
  }

  /** Empreinte d'un jeton d'invitation, pour ne jamais stocker le lien en clair. */
  static hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
