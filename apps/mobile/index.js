/**
 * @format
 */

import { AppRegistry, LogBox } from 'react-native';

/**
 * React Native déconseille les imports profonds de son propre paquet, mais
 * n'offre aucun accès public à l'adresse de son serveur de développement —
 * dont `src/api/client.ts` a besoin pour joindre l'API depuis un téléphone
 * réel. Les deux chemins vers ce module déclenchent le même message, et
 * `NativeModules.SourceCode` rend un objet vide en architecture nouvelle.
 *
 * Ce message est donc tu, et lui seul : tout autre avertissement reste
 * visible. Il est posé ici, avant le premier import applicatif, parce qu'il
 * est émis au chargement du module — le taire depuis `client.ts` arriverait
 * trop tard.
 */
LogBox.ignoreLogs([/Deep imports from the 'react-native' package are deprecated/]);

const App = require('./App').default;
const { name: appName } = require('./app.json');

AppRegistry.registerComponent(appName, () => App);
