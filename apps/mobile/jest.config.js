module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['./jest.setup.js'],
  // Ces paquets sont publiés en JavaScript moderne : Babel doit les traduire pour Jest. pnpm les range sous
  // node_modules/.pnpm/<paquet>/node_modules/, d'où la partie facultative du motif.
  transformIgnorePatterns: [
    'node_modules/(?!(?:\\.pnpm/[^/]+/node_modules/)?(?:(?:jest-)?react-native|@react-native(?:-community)?|@react-navigation|@notifee)[^/]*/)',
  ],
};
