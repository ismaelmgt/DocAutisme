/* eslint-env jest */
// Les modules natifs n'existent pas hors d'un téléphone : Jest reçoit les versions factices de leurs auteurs.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@notifee/react-native', () => require('@notifee/react-native/jest-mock'));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
