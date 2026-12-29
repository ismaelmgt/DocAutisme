import { Platform } from 'react-native';

/**
 * Faire glisser vers le bas ferme le clavier.
 *
 * Sans cela, un clavier ouvert sur un écran long reste en travers du chemin :
 * il masque la moitié de la page et rien n'indique comment s'en défaire, sinon
 * valider un champ. Le geste attendu — pousser le clavier vers le bas — doit
 * fonctionner comme partout ailleurs sur le téléphone.
 *
 * iOS suit le doigt (`interactive`) ; Android n'a pas cet équivalent et ferme
 * dès que la page défile.
 */
export const FERMETURE_CLAVIER = Platform.OS === 'ios' ? 'interactive' : 'on-drag';

/**
 * Propriétés à poser sur toute zone défilante contenant une saisie.
 *
 * `keyboardShouldPersistTaps: 'handled'` fait qu'un appui hors d'un champ ferme
 * le clavier sans avaler le geste destiné à un bouton — les deux ensemble
 * couvrent les deux façons de s'en débarrasser : le glissement et l'appui à
 * côté.
 */
export const CLAVIER = {
  keyboardDismissMode: FERMETURE_CLAVIER,
  keyboardShouldPersistTaps: 'handled',
} as const;
