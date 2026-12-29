/**
 * Mise en forme des dates.
 *
 * `text-transform: capitalize` met une majuscule à chaque mot et produit
 * « Mardi 22 Septembre À 10:00 ». En français, seul le premier caractère prend
 * la majuscule.
 */
export function capitalizeFirst(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export const formatLongDateTime = (iso: string): string =>
  capitalizeFirst(
    new Date(iso).toLocaleString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    }),
  );

export const formatShortDateTime = (iso: string): string =>
  capitalizeFirst(
    new Date(iso).toLocaleString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
  );

export const formatTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/**
 * « 2019-04-12 » → « 12/04/2019 ».
 *
 * On découpe la chaîne au lieu de passer par `new Date` : une date seule est
 * lue en UTC et réaffichée en heure locale, ce qui décale le jour d'un cran
 * pour tout fuseau à l'ouest. Une date de naissance ne se décale pas.
 */
export const formatDateFr = (isoDate: string): string => {
  const [annee, mois, jour] = isoDate.slice(0, 10).split('-');
  return jour && mois && annee ? `${jour}/${mois}/${annee}` : isoDate;
};

export const formatPrice = (cents: number): string => `${Math.round(cents / 100)} € / heure`;
