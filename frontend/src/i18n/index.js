import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import fr from './fr.json';
import en from './en.json';

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { fr: { translation: fr }, en: { translation: en } },
    fallbackLng: 'fr',
    defaultNS: 'translation',
    // Détection : localStorage > navigator.language > fallback fr
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: 'ujam_lang',
    },
    interpolation: { escapeValue: false },
    // Si une clé manque en anglais, utilise le français
    supportedLngs: ['fr', 'en'],
  });

export default i18n;
