import { PipeTransform } from '@nestjs/common';
import { ZodSchema } from 'zod';
import { ApiException } from './api-error';

/**
 * Valide un corps de requête / une query avec un schéma de @paps/shared.
 * L'app mobile valide ses formulaires avec exactement le même schéma : les règles
 * ne peuvent pas diverger entre le client et le serveur.
 */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);

    if (!result.success) {
      const fields: Record<string, string[]> = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || '_';
        (fields[key] ??= []).push(issue.message);
      }
      const first = result.error.issues[0]?.message ?? 'Requête invalide';
      throw ApiException.validation(first, fields);
    }

    return result.data;
  }
}
