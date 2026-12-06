/* Modules natifs simulés pour les tests (Jest uniquement, jamais dans l'application). */
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
