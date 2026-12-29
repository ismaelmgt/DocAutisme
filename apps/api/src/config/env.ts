import { z } from 'zod';

/**
 * L'application refuse de démarrer si la configuration est incomplète.
 * Un secret JWT manquant doit tuer le process, pas produire des jetons faibles.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL manquant'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET doit faire au moins 32 caractères'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET doit faire au moins 32 caractères'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('30d'),

  S3_ENDPOINT: z.string().default('http://localhost:9000'),
  S3_ACCESS_KEY: z.string().default('paps'),
  S3_SECRET_KEY: z.string().default('paps_dev_password'),
  S3_BUCKET: z.string().default('paps-media'),

  /// Envoi des e-mails. Sans SMTP_HOST, le transport « log » écrit le message
  /// dans les journaux : le développement n'expédie rien par erreur, et
  /// l'absence de serveur ne fait pas échouer une réservation.
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_SECURE: z.coerce.boolean().default(false),
  MAIL_FROM: z.string().default('Doc Autiste <ne-pas-repondre@docautiste.fr>'),
  /// Préfixe des liens contenus dans les e-mails.
  PUBLIC_APP_URL: z.string().default('https://docautiste.fr'),

  /// Connexion Google et synchronisation de l'agenda. Toutes facultatives :
  /// sans elles, l'API tourne normalement et les écrans masquent Google plutôt
  /// que de proposer un bouton qui échouerait.
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  /// Identifiants clients supplémentaires acceptés à la vérification d'un jeton
  /// d'identité, séparés par des virgules : iOS et Android ont chacun le leur.
  GOOGLE_CLIENT_IDS: z.string().optional(),
  /// Repli si la console refusait `calendar.app.created`, qui est le périmètre
  /// le plus étroit — il ne donne accès qu'aux agendas créés par l'application.
  GOOGLE_CALENDAR_SCOPE: z.string().optional(),

  /// Vide tant que les comptes stores ne sont pas ouverts : le module billing
  /// bascule alors en mode bac à sable local (aucun achat réel possible).
  REVENUECAT_WEBHOOK_SECRET: z.string().optional(),
  REVENUECAT_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  · ${issue.path.join('.')} : ${issue.message}`)
      .join('\n');
    throw new Error(`Configuration invalide :\n${details}`);
  }

  return parsed.data;
}

/** Aucun SMTP configuré : les e-mails partent dans les journaux. */
export const IS_MAIL_LOGGING = (env: Env): boolean => !env.SMTP_HOST;

export const IS_BILLING_SANDBOX = (env: Env): boolean => !env.REVENUECAT_WEBHOOK_SECRET;
