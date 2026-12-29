import { Platform } from 'react-native';

/**
 * Design system PAP's — repris du relevé CSS de l'app en production
 * (voir 05-design-system.md du pack de specs).
 *
 * Deux univers de couleur portent tout le produit :
 *   · teal   = confiance, soin, actions principales ;
 *   · ambre  = premium, paiement, déblocage.
 * Ne pas les mélanger : un bouton ambre annonce toujours une dépense.
 */

export const colors = {
  // Teal — identité et actions
  primary: '#0d9488',
  primaryDark: '#0f766e',
  primaryLight: '#ccfbf1',
  primaryTint: '#f0fdfa',

  // Ambre — premium et monétisation
  premium: '#d97706',
  premiumDark: '#b45309',
  premiumLight: '#fef3c7',
  premiumTint: '#fffbeb',

  // Orange — espace professionnel
  pro: '#f97316',
  proLight: '#ffedd5',

  // Violet — administration
  admin: '#8b5cf6',
  adminLight: '#f3e8ff',

  // Rose — favoris
  favorite: '#f43f5e',
  favoriteLight: '#fff1f2',

  // Émeraude — coordonnées débloquées
  success: '#059669',
  successLight: '#ecfdf5',
  successBorder: '#a7f3d0',

  // Rouge — erreurs et modération
  danger: '#e11d48',
  dangerLight: '#fff1f2',

  // Neutres
  background: '#f8fafc',
  surface: '#ffffff',
  surfaceMuted: '#f1f5f9',
  text: '#0f172a',
  textMuted: '#64748b',
  textFaint: '#94a3b8',
  border: '#e2e8f0',
  borderStrong: '#cbd5e1',
  overlay: 'rgba(15, 23, 42, 0.6)',
  locked: '#0f172a',
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 20,
  xl: 24,
  pill: 999,
} as const;

/**
 * Hauteur de la barre d'onglets, hors marge système. Les écrans qui vivent
 * dedans doivent la réserver au bas de leur défilement : sans cela, leur
 * dernière carte passe sous la barre et devient inatteignable.
 */
export const TAB_BAR_HEIGHT = 60;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/**
 * Le produit est dense : beaucoup de 12-14 px en semibold, des micro-labels en
 * majuscules. Les polices Outfit / Plus Jakarta Sans du web ne sont pas encore
 * embarquées côté natif (ça demande d'ajouter les fichiers .ttf aux projets iOS
 * et Android) : on utilise pour l'instant la police système, qui a la même
 * palette de graisses.
 */
export const typography = {
  family: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: 'System',
  }),
  h1: { fontSize: 26, fontWeight: '800', letterSpacing: -0.3 },
  h2: { fontSize: 20, fontWeight: '800', letterSpacing: -0.2 },
  h3: { fontSize: 17, fontWeight: '700' },
  title: { fontSize: 15, fontWeight: '700' },
  body: { fontSize: 14, fontWeight: '500' },
  bodyStrong: { fontSize: 14, fontWeight: '700' },
  small: { fontSize: 12, fontWeight: '500' },
  smallStrong: { fontSize: 12, fontWeight: '700' },
  micro: { fontSize: 11, fontWeight: '600' },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
} as const;

export const shadow = {
  card: Platform.select({
    ios: {
      shadowColor: '#0f172a',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 8,
    },
    android: { elevation: 2 },
    default: {},
  }),
  raised: Platform.select({
    ios: {
      shadowColor: '#0f172a',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.1,
      shadowRadius: 20,
    },
    android: { elevation: 8 },
    default: {},
  }),
  /** Halo d'une fiche sponsorisée, accordé au badge qui l'annonce. */
  premium: Platform.select({
    ios: {
      shadowColor: '#d97706',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 12,
    },
    android: { elevation: 4 },
    default: {},
  }),
} as const;

/** Formate des centimes en euros — les montants ne transitent qu'en entiers. */
export function formatPrice(cents: number): string {
  return `${(cents / 100).toLocaleString('fr-FR', {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })} €`;
}
