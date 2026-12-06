/**
 * Langue utilisée par les formats (dates, durées, nombres), tenue à jour par i18n/index.ts.
 * Module sans dépendance pour rester testable : valeurs par défaut en français.
 */
export type Lang = 'fr' | 'en';

let lang: Lang = 'fr';
let tag = 'fr-FR';
const cache = new Map<string, Intl.DateTimeFormat>();

/** Langue de l'interface d'après le choix et la langue effective d'Android. */
export function resolveLang(appLocale: string | null | undefined): Lang {
  return appLocale?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

/** Étiquette BCP 47 pour Intl : celle du téléphone si elle correspond à la langue, sinon une valeur sûre. */
export function intlTag(l: Lang, appLocale: string | null | undefined): string {
  const t = appLocale ?? '';
  if (t.toLowerCase().startsWith(l)) {
    return t;
  }
  return l === 'fr' ? 'fr-FR' : 'en-GB';
}

export function setFormatLocale(l: Lang, appLocale?: string | null): void {
  const next = intlTag(l, appLocale);
  if (next !== tag) {
    cache.clear();
  }
  lang = l;
  tag = next;
}

export function currentLang(): Lang {
  return lang;
}

/** Formateur de dates mis en cache pour la langue courante. */
export function dateFormat(
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = JSON.stringify(options);
  let f = cache.get(key);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(tag, options);
    } catch {
      f = new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', options);
    }
    cache.set(key, f);
  }
  return f;
}

/** Séparateur décimal : virgule en français, point en anglais. */
export function decimal(value: string): string {
  return lang === 'fr' ? value.replace('.', ',') : value;
}
