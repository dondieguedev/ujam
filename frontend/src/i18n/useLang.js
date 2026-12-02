/**
 * Hook léger pour alterner entre deux valeurs fr/en sans clé de traduction.
 * Utile pour les pages admin qui ont des textes courts et nombreux.
 *
 * Usage :
 *   const { l, t } = useLang();
 *   l('Membres', 'Members')   → 'Members' si langue = en
 *   t('common.save')          → 'Save' si langue = en
 */
import { useTranslation } from 'react-i18next';

export function useLang() {
  const { t, i18n } = useTranslation();
  const isEn = i18n.resolvedLanguage === 'en';
  /** Choisit fr ou en selon la langue active. */
  const l = (fr, en) => isEn ? en : fr;
  return { t, l, isEn, lang: i18n.resolvedLanguage };
}
