import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { ApiError, ApiErrorCode } from '@paps/shared';

/**
 * Toute erreur sortante prend la forme `ApiError` : { code, message, fields? }.
 * Les détails techniques (stack, message Prisma) restent dans les logs serveur —
 * jamais dans la réponse, qui parle à un parent, pas à un développeur.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const body = this.toApiError(payload, status);

      if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
        this.logger.error(exception.message, exception.stack);
      }

      void reply.status(status).send(body);
      return;
    }

    this.logger.error(
      exception instanceof Error ? exception.message : 'Erreur inconnue',
      exception instanceof Error ? exception.stack : undefined,
    );

    const body: ApiError = {
      code: 'INTERNAL',
      message: "Une erreur inattendue s'est produite. Réessayez dans un instant.",
    };
    void reply.status(HttpStatus.INTERNAL_SERVER_ERROR).send(body);
  }

  private toApiError(payload: unknown, status: number): ApiError {
    if (typeof payload === 'object' && payload !== null && 'code' in payload) {
      const candidate = payload as Partial<ApiError>;
      return {
        code: (candidate.code ?? 'INTERNAL') as ApiErrorCode,
        message: candidate.message ?? 'Erreur',
        ...(candidate.fields ? { fields: candidate.fields } : {}),
      };
    }

    // Exceptions Nest natives (404 de routage, 429 du throttler…).
    const message =
      typeof payload === 'string'
        ? payload
        : typeof payload === 'object' && payload !== null && 'message' in payload
          ? String((payload as { message: unknown }).message)
          : 'Erreur';

    return { code: this.codeForStatus(status), message };
  }

  private codeForStatus(status: number): ApiErrorCode {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'VALIDATION_FAILED';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHENTICATED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.PAYMENT_REQUIRED:
        return 'PAYMENT_REQUIRED';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'RATE_LIMITED';
      default:
        return 'INTERNAL';
    }
  }
}
