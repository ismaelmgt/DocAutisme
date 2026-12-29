/**
 * Icônes dessinées plutôt que typographiées.
 *
 * Les glyphes Unicode employés jusqu'ici — ♛ ⌖ ◷ ✦ ✓ ✉ 🔒 ★ — dépendent de la
 * police installée : là où elle ne les porte pas, le navigateur affiche un
 * rectangle vide, et le badge Premium paraît alors ne pas s'afficher du tout.
 * Un tracé SVG rend la même chose partout, s'aligne sur la taille du texte
 * (`1em`) et prend la couleur courante.
 */
export type NomIcone =
  | 'couronne'
  | 'etincelle'
  | 'position'
  | 'horloge'
  | 'coche'
  | 'cadenas'
  | 'enveloppe'
  | 'etoile';

const TRACES: Record<NomIcone, { d: string; remplir?: boolean }> = {
  couronne: { d: 'M3 17h18l-1.6-9-4.4 3.6L12 5 9 11.6 4.6 8 3 17Z', remplir: true },
  etincelle: { d: 'M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3Z', remplir: true },
  position: { d: 'M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Zm0-8.2a2.8 2.8 0 1 1 0-5.6 2.8 2.8 0 0 1 0 5.6Z', remplir: true },
  horloge: { d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm.9 4.5v4.9l3.6 2.2-.9 1.5-4.5-2.7V7.5h1.8Z', remplir: true },
  coche: { d: 'M20 6 9 17l-5-5' },
  cadenas: { d: 'M7 10V7a5 5 0 0 1 10 0v3h1.2c.9 0 1.6.7 1.6 1.6v7.8c0 .9-.7 1.6-1.6 1.6H5.8c-.9 0-1.6-.7-1.6-1.6v-7.8c0-.9.7-1.6 1.6-1.6H7Zm2 0h6V7a3 3 0 1 0-6 0v3Z', remplir: true },
  enveloppe: { d: 'M3 6.5h18v11H3v-11Zm1.8 1.3L12 12.6l7.2-4.8', },
  etoile: { d: 'M12 3.6l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9L12 3.6Z', remplir: true },
};

export function Icone({
  nom,
  taille = '1em',
  className,
}: {
  nom: NomIcone;
  /** Par défaut `1em` : l'icône suit la taille du texte qui l'entoure. */
  taille?: number | string;
  className?: string;
}) {
  const trace = TRACES[nom];
  return (
    <svg
      className={className}
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill={trace.remplir ? 'currentColor' : 'none'}
      stroke={trace.remplir ? 'none' : 'currentColor'}
      strokeWidth={trace.remplir ? undefined : 2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ flex: 'none', display: 'inline-block', verticalAlign: '-0.12em' }}
    >
      <path d={trace.d} />
    </svg>
  );
}
