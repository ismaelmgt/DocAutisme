import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorCode } from '@paps/shared';

/**
 * Erreur métier portant un code stable. L'app mobile s'y branche pour décider
 * quoi faire (ouvrir le paywall sur PAYMENT_REQUIRED, l'écran de login sur
 * UNAUTHENTICATED…) plutôt que d'interpréter un message français.
 */
export class ApiException extends HttpException {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    status: HttpStatus,
    readonly fields?: Record<string, string[]>,
  ) {
    super({ code, message, fields }, status);
  }

  static validation(message: string, fields?: Record<string, string[]>): ApiException {
    return new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST, fields);
  }

  static unauthenticated(message = 'Authentification requise'): ApiException {
    return new ApiException('UNAUTHENTICATED', message, HttpStatus.UNAUTHORIZED);
  }

  static invalidCredentials(): ApiException {
    return new ApiException(
      'INVALID_CREDENTIALS',
      'Email ou mot de passe incorrect',
      HttpStatus.UNAUTHORIZED,
    );
  }

  static emailAlreadyUsed(): ApiException {
    return new ApiException(
      'EMAIL_ALREADY_USED',
      'Un compte existe déjà avec cette adresse email',
      HttpStatus.CONFLICT,
    );
  }

  static forbidden(message = "Vous n'avez pas accès à cette ressource"): ApiException {
    return new ApiException('FORBIDDEN', message, HttpStatus.FORBIDDEN);
  }

  static notFound(message = 'Ressource introuvable'): ApiException {
    return new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);
  }

  /** Aucun droit d'accès : l'app doit ouvrir le paywall. */
  static paymentRequired(
    message = 'Vous devez souscrire un abonnement ou acheter un contact unique (5€).',
  ): ApiException {
    return new ApiException('PAYMENT_REQUIRED', message, HttpStatus.PAYMENT_REQUIRED);
  }

  static contactLocked(
    message = 'Veuillez débloquer les coordonnées de ce praticien pour lui écrire.',
  ): ApiException {
    return new ApiException('CONTACT_LOCKED', message, HttpStatus.FORBIDDEN);
  }

  static bannedWord(word: string): ApiException {
    return new ApiException(
      'BANNED_WORD',
      `Votre annonce contient un mot proscrit ("${word}"). Veuillez le modifier.`,
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}
