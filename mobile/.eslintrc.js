module.exports = {
  root: true,
  extends: '@react-native',
  rules: {
    // « void promesse() » marque explicitement une promesse volontairement non attendue.
    'no-void': ['error', { allowAsStatement: true }],
  },
};
