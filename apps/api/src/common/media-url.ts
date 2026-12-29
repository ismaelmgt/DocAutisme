import type { ConfigService } from '@nestjs/config';

/**
 * Base publique des médias (avatars, pièces jointes non chiffrées).
 *
 * Centralisée ici : trois services la dérivaient chacun de leur côté, avec
 * des replis divergents, et une migration de bucket devait être répétée
 * autant de fois. Le repli reprend celui déclaré dans `config/env.ts`.
 */
export function mediaBaseUrl(config: ConfigService): string {
  const endpoint = config.get<string>('S3_ENDPOINT', 'http://localhost:9000');
  const bucket = config.get<string>('S3_BUCKET', 'paps-media');
  return `${endpoint}/${bucket}`;
}
