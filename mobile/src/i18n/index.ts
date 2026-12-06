import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  initialAppLanguage,
  monitor,
  type AppLanguage,
  type LanguageChoice,
} from '../native/monitor';
import { en } from './en';
import { fr } from './fr';
import { resolveLang, setFormatLocale, type Lang } from './locale';

/**
 * Langue de l'interface = langue de l'application côté Android (choix dans Paramètres,
 * sinon langue du téléphone) : français si elle est française, anglais sinon.
 * Les notifications du service natif suivent la même langue.
 */
const initial = initialAppLanguage();
const initialLang: Lang = resolveLang(initial?.appLocale ?? 'fr');
setFormatLocale(initialLang, initial?.appLocale);

void i18n.use(initReactI18next).init({
  lng: initialLang,
  fallbackLng: 'en',
  resources: { fr: { translation: fr }, en: { translation: en } },
  interpolation: { escapeValue: false }, // React échappe déjà
  returnNull: false,
});

function applyLanguage(info: AppLanguage | null): void {
  if (!info) {
    return;
  }
  const lang = resolveLang(info.appLocale);
  setFormatLocale(lang, info.appLocale);
  if (i18n.language !== lang) {
    void i18n.changeLanguage(lang);
  }
}

/** Choix de la langue (Paramètres) : "" = langue du téléphone. */
export async function setAppLanguage(choice: LanguageChoice): Promise<void> {
  if (choice) {
    // Bascule immédiate de l'interface, sans attendre Android.
    applyLanguage({ appLocale: choice, languageChoice: choice });
  }
  applyLanguage(await monitor.setAppLanguage(choice));
}

/** Au retour au premier plan : la langue a pu changer dans les réglages Android. */
export async function syncAppLanguage(): Promise<AppLanguage | null> {
  const info = await monitor.getAppLanguage();
  applyLanguage(info);
  return info;
}

export default i18n;
