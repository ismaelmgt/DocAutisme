/**
 * Offres PAP's.
 *
 * Le parent ne paie rien : ni les coordonnées, ni la prise de rendez-vous, ni
 * la messagerie. Une famille d'enfant autiste est déjà exsangue, et lui faire
 * acheter le numéro d'un orthophoniste fermait la porte à celles qui en ont le
 * plus besoin. La plateforme se rémunère côté praticien, qui paie volontiers
 * pour remplir son agenda.
 *
 * Conséquence pratique : l'abonnement praticien est un service professionnel
 * entre entreprises, pas du contenu numérique vendu au grand public. Il
 * n'entre donc pas dans l'achat intégré obligatoire d'Apple et se règle hors
 * application — ce que l'ancien modèle parent, lui, aurait imposé.
 */

export const PRACTITIONER_PLANS = ['FREE', 'PREMIUM'] as const;
export type SpecialistPlan = (typeof PRACTITIONER_PLANS)[number];

export interface PractitionerPlanDefinition {
  id: SpecialistPlan;
  label: string;
  /** Montant de référence en centimes d'euro, hors taxes. */
  referencePriceCents: number;
  billingNote: string;
  description: string;
  /** Ce que le praticien obtient, dans l'ordre où ça compte pour lui. */
  features: readonly string[];
}

export const PRACTITIONER_PLAN_DEFINITIONS: Record<
  SpecialistPlan,
  PractitionerPlanDefinition
> = {
  FREE: {
    id: 'FREE',
    label: 'Gratuit',
    referencePriceCents: 0,
    billingNote: 'Sans engagement',
    description:
      'Tout le métier : votre fiche dans l’annuaire, la réservation en ligne, votre agenda et vos patients.',
    features: [
      'Fiche publiée dans l’annuaire',
      'Réservation en ligne sur vos créneaux',
      'Agenda et file des demandes',
      'Annuaire de vos patients et suivis',
      'Messagerie avec les familles',
    ],
  },
  PREMIUM: {
    id: 'PREMIUM',
    label: 'Premium',
    referencePriceCents: 3900,
    billingNote: 'Par mois, hors taxes, résiliable à tout moment',
    description:
      'Votre fiche passe devant dans les résultats de recherche, avec un badge qui la distingue.',
    features: [
      'Tout le plan gratuit',
      'Mise en avant dans les résultats',
      'Badge Premium sur votre fiche',
    ],
  },
};

export function formatEuroCents(cents: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
}
