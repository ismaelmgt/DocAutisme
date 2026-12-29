/**
 * Déclaration du module React Native qui porte l'URL du bundle.
 *
 * On le prend à sa vraie place, sous `src/private/`, et non par le chemin
 * `Libraries/NativeModules/specs/NativeSourceCode` qui n'en est qu'un réexport :
 * ce dernier déclenche l'avertissement « Deep imports from the 'react-native'
 * package are deprecated », visible dans l'application à chaque démarrage.
 *
 * Aucun accès public n'existe pour cette information, et `NativeModules
 * .SourceCode` rend un objet vide en architecture nouvelle (mesuré sur
 * émulateur le 2026-09-21). Le chemin `./src/private/*` est ouvert par
 * `patches/react-native@0.87.1.patch`, sans quoi Metro refuse de le résoudre.
 */
declare module 'react-native/src/private/specs_DEPRECATED/modules/NativeSourceCode' {
  interface SourceCodeConstants {
    /** URL du bundle : `http://…` servi par Metro, `file://…` s'il est embarqué. */
    scriptURL: string;
  }
  const NativeSourceCode: { getConstants(): SourceCodeConstants };
  export default NativeSourceCode;
}
