import { Injectable, Logger } from '@nestjs/common';

export interface RegistryCompany {
  siren: string;
  name: string;
  /** « A » actif, « C » cessé. */
  administrativeState: string;
  activityCode: string | null;
  officers: string[];
}

const SEARCH_URL = 'https://recherche-entreprises.api.gouv.fr/search';
const TIMEOUT_MS = 8_000;

/**
 * Consultation de l'annuaire des entreprises (API publique de l'État).
 *
 * Gratuite et sans clé. Elle donne la dénomination, l'état administratif, le
 * code d'activité et les dirigeants — de quoi confronter ce qu'un praticien
 * déclare à ce que le registre dit réellement.
 *
 * Il n'existe pas d'équivalent libre pour les numéros RPPS/ADELI : la
 * passerelle de l'Agence du numérique en santé exige un agrément. Ces numéros
 * ne sont donc contrôlés que sur leur forme, et le modérateur reste seul juge.
 */
@Injectable()
export class RegistryService {
  private readonly logger = new Logger(RegistryService.name);

  async lookupCompany(siren: string): Promise<RegistryCompany | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const response = await fetch(`${SEARCH_URL}?q=${encodeURIComponent(siren)}&per_page=1`, {
        signal: controller.signal,
        headers: { accept: 'application/json' },
      });
      if (!response.ok) return null;

      const payload = (await response.json()) as {
        results?: {
          siren?: string;
          nom_complet?: string;
          etat_administratif?: string;
          activite_principale?: string;
          dirigeants?: { nom?: string; prenoms?: string; denomination?: string }[];
        }[];
      };

      const match = payload.results?.find((entry) => entry.siren === siren);
      if (!match) return null;

      return {
        siren: match.siren ?? siren,
        name: match.nom_complet ?? '',
        administrativeState: match.etat_administratif ?? '',
        activityCode: match.activite_principale ?? null,
        officers: (match.dirigeants ?? [])
          .map((officer) =>
            officer.denomination ?? [officer.prenoms, officer.nom].filter(Boolean).join(' '),
          )
          .filter((name): name is string => Boolean(name)),
      };
    } catch (error) {
      // Un registre injoignable ne doit pas valoir refus : le dossier part en
      // examen humain plutôt que d'être rejeté à tort.
      this.logger.warn(`Annuaire des entreprises injoignable : ${(error as Error).message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
