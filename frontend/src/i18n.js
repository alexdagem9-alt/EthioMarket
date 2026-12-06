import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './translations/en.json';
import am from './translations/am.json';
const saved = document.cookie.match(/(?:^|; )em_lang=(en|am)/)?.[1];
i18n.use(initReactI18next).init({ resources: { en: { translation: en }, am: { translation: am } }, lng: saved || 'en', fallbackLng: 'en', interpolation: { escapeValue: false } });
const apply = (l) => { document.documentElement.lang = l; document.cookie = `em_lang=${l}; path=/; max-age=31536000; samesite=lax`; };
apply(i18n.language); i18n.on('languageChanged', apply);
export default i18n;
