/**
 * Rendu de l'application au premier lancement : aucun serveur configuré →
 * écran de connexion (aucune donnée fictive).
 */
import { render, screen } from '@testing-library/react-native';
import App from '../App';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest'),
);
jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AfterFirstUnlockThisDeviceOnly',
  },
  setGenericPassword: jest.fn(async () => ({ service: 's', storage: 'x' })),
  getGenericPassword: jest.fn(async () => false),
  resetGenericPassword: jest.fn(async () => true),
}));

it('affiche l’écran de connexion sans configuration', async () => {
  await render(<App />);
  expect(await screen.findByText('Connexion à Jellyfin')).toBeTruthy();
  expect(screen.getByText('Tester la connexion')).toBeTruthy();
});
