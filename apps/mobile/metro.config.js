const path = require('node:path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

/**
 * Metro en monorepo : par défaut il ne surveille que le dossier de l'app et
 * ignorerait donc packages/shared. Les deux réglages ci-dessous lui apprennent
 * l'existence de la racine du dépôt.
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  // Recharge à chaud quand un type ou un schéma partagé change.
  watchFolders: [workspaceRoot],
  resolver: {
    nodeModulesPaths: [
      path.resolve(projectRoot, 'node_modules'),
      path.resolve(workspaceRoot, 'node_modules'),
    ],
    // Une seule copie de React doit être chargée : deux instances font planter
    // les hooks au premier rendu.
    disableHierarchicalLookup: false,
  },
};

module.exports = mergeConfig(getDefaultConfig(projectRoot), config);
