import { Injectable, Logger } from '@nestjs/common';
import { ApiException } from '../common/api-error';

const API = 'https://www.googleapis.com/calendar/v3';

/** Nom de l'agenda dédié créé dans le compte Google de l'utilisateur. */
export const CALENDAR_NAME = 'Doc Autiste';
export const CALENDAR_DESCRIPTION =
  'Rendez-vous synchronisés depuis Doc Autiste. Cet agenda est géré par l’application : '
  + 'le dissocier depuis vos paramètres le supprime entièrement.';

/** Les instants sont en UTC ; Google a besoin du fuseau pour l'affichage. */
export const TIME_ZONE = 'Europe/Paris';

export interface CalendarEventInput {
  summary: string;
  description?: string;
  location?: string;
  startsAt: Date;
  endsAt: Date;
}

@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);

  /**
   * Agenda dédié de l'utilisateur, créé au besoin.
   *
   * On ne se sert jamais de l'agenda principal : y écrire mêlerait nos
   * événements aux siens, et les retirer à la dissociation supposerait de
   * distinguer les nôtres des autres. Un agenda à part rend la sortie triviale.
   */
  async ensureCalendar(accessToken: string, existingId: string | null): Promise<string> {
    if (existingId) {
      const found = await this.call(accessToken, `/calendars/${encodeURIComponent(existingId)}`, {
        method: 'GET',
        allowMissing: true,
      });
      // L'utilisateur a pu supprimer l'agenda depuis Google : on le recrée
      // plutôt que d'échouer à chaque synchronisation suivante.
      if (found) return existingId;
      this.logger.warn('Agenda dédié introuvable chez Google, recréation');
    }

    const created = await this.call(accessToken, '/calendars', {
      method: 'POST',
      body: { summary: CALENDAR_NAME, description: CALENDAR_DESCRIPTION, timeZone: TIME_ZONE },
    });
    const id = String((created as { id: string }).id);

    // Couleur et repli sur l'accent de l'application, pour que l'agenda se
    // reconnaisse au premier coup d'œil parmi ceux de l'utilisateur.
    await this.call(accessToken, `/users/me/calendarList/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { backgroundColor: '#0d9488', foregroundColor: '#ffffff', selected: true },
      query: { colorRgbFormat: 'true' },
      allowMissing: true,
    });

    return id;
  }

  async insertEvent(accessToken: string, calendarId: string, input: CalendarEventInput): Promise<string> {
    const created = await this.call(accessToken, `/calendars/${encodeURIComponent(calendarId)}/events`, {
      method: 'POST',
      body: this.body(input),
    });
    return String((created as { id: string }).id);
  }

  /** Renvoie faux si l'événement n'existe plus chez Google : il faut le recréer. */
  async patchEvent(
    accessToken: string,
    calendarId: string,
    eventId: string,
    input: CalendarEventInput,
  ): Promise<boolean> {
    const updated = await this.call(
      accessToken,
      `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      { method: 'PATCH', body: this.body(input), allowMissing: true },
    );
    return updated !== null;
  }

  /** Suppression idempotente : un événement déjà absent est un succès. */
  async deleteEvent(accessToken: string, calendarId: string, eventId: string): Promise<void> {
    await this.call(
      accessToken,
      `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE', allowMissing: true },
    );
  }

  /** Suppression de l'agenda dédié, geste central de la dissociation. */
  async deleteCalendar(accessToken: string, calendarId: string): Promise<void> {
    await this.call(accessToken, `/calendars/${encodeURIComponent(calendarId)}`, {
      method: 'DELETE',
      allowMissing: true,
    });
  }

  private body(input: CalendarEventInput): Record<string, unknown> {
    return {
      summary: input.summary,
      description: input.description,
      location: input.location,
      start: { dateTime: input.startsAt.toISOString(), timeZone: TIME_ZONE },
      end: { dateTime: input.endsAt.toISOString(), timeZone: TIME_ZONE },
      status: 'confirmed',
      // L'application pose déjà ses propres rappels ; on laisse à Google ceux
      // que l'utilisateur a réglés pour cet agenda, sans en imposer d'autres.
      reminders: { useDefault: true },
      source: { title: CALENDAR_NAME },
    };
  }

  private async call(
    accessToken: string,
    path: string,
    options: {
      method: string;
      body?: unknown;
      query?: Record<string, string>;
      /** 404 et 410 rendent `null` au lieu de lever : l'objet a déjà disparu. */
      allowMissing?: boolean;
    },
  ): Promise<unknown | null> {
    const query = options.query ? `?${new URLSearchParams(options.query).toString()}` : '';
    const response = await fetch(`${API}${path}${query}`, {
      method: options.method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(options.body ? { 'content-type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    if (response.status === 404 || response.status === 410) {
      if (options.allowMissing) return null;
      throw ApiException.notFound('Cet élément n’existe plus dans l’agenda Google');
    }
    if (response.status === 204) return {};
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      this.logger.warn(`Google Agenda ${options.method} ${path} → ${response.status} ${detail.slice(0, 200)}`);
      throw ApiException.validation(
        response.status === 403
          ? 'Google a refusé l’accès à l’agenda. Reconnectez votre compte.'
          : 'L’agenda Google n’a pas répondu correctement.',
      );
    }
    return response.json().catch(() => ({}));
  }
}
