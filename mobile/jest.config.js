module.exports = {
  preset: '@react-native/jest-preset',
  // Bibliothèques publiées en ESM : à transformer par Babel.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-vector-icons|@react-native-async-storage|@react-navigation|react-native-.*)/)',
  ],
  setupFiles: ['./jest.setup.js'],
};
