/**
 * Conversion des dates saisies à la main.
 *
 * Ces fonctions vivaient dans `ParentIdentityForm`, mais `DateField` en a
 * besoin et le formulaire utilise `DateField` : les laisser là créait un cycle
 * d'import, que Metro signale à chaque démarrage. Un module sans dépendance
 * casse le cycle et donne un seul endroit où la convention JJ/MM/AAAA est
 * définie.
 */

/**
 * Saisie JJ/MM/AAAA : les séparateurs s'écrivent tout seuls et l'effacement
 * reste naturel. Les chiffres au-delà de huit sont ignorés.
 */
export function formatFrenchDate(input: string, previous: string): string {
  // L'utilisateur vient d'effacer un séparateur : on retire aussi le chiffre.
  if (input.length < previous.length && previous.endsWith('/')) {
    return input.slice(0, -1);
  }
  const digits = input.replace(/\D/g, '').slice(0, 8);
  const parts = [
    digits.slice(0, 2),
    digits.slice(2, 4),
    digits.slice(4, 8),
  ].filter(part => part.length > 0);
  const joined = parts.join('/');
  // Séparateur ajouté dès qu'un bloc est plein, tant qu'on écrit.
  if (
    input.length > previous.length &&
    (digits.length === 2 || digits.length === 4)
  ) {
    return `${joined}/`;
  }
  return joined;
}

/** JJ/MM/AAAA → AAAA-MM-JJ. Chaîne vide si la saisie est incomplète. */
export function toIsoDate(french: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(french.trim());
  if (!match) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/** AAAA-MM-JJ → JJ/MM/AAAA, pour réafficher une fiche existante. */
export function fromIsoDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}
