/* ============================================================
   sdk.dll — Idioma
   Fila de botones de texto (ES EN PT FR), sin menú desplegable.
   Guarda la elección en localStorage y la aplica al documento.
   ============================================================ */

(() => {
  'use strict';

  const { TRANSLATIONS, DEFAULT_LANG } = window.I18N || {};
  if (!TRANSLATIONS) return;

  const STORAGE_KEY = 'sdkdll-lang';

  const stored = () => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  };

  const remember = (code) => {
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      /* modo privado */
    }
  };

  const browserLang = () => {
    const base = (navigator.language || '').toLowerCase().split('-')[0];
    return TRANSLATIONS[base] ? base : null;
  };

  const current = () => {
    const saved = stored();
    if (saved && TRANSLATIONS[saved]) return saved;
    return browserLang() || DEFAULT_LANG;
  };

  const apply = (code) => {
    const dict = TRANSLATIONS[code] || TRANSLATIONS[DEFAULT_LANG];

    document.querySelectorAll('[data-i18n]').forEach((node) => {
      const key = node.getAttribute('data-i18n');
      if (dict[key]) node.textContent = dict[key];
    });

    // Valores con marcado propio (una negrita suelta, nada más)
    document.querySelectorAll('[data-i18n-html]').forEach((node) => {
      const key = node.getAttribute('data-i18n');
      if (key && dict[key]) node.innerHTML = dict[key];
    });

    document.querySelectorAll('[data-i18n-attr]').forEach((node) => {
      const [attr, key] = node.getAttribute('data-i18n-attr').split(':');
      if (dict[key]) node.setAttribute(attr, dict[key]);
    });

    document.documentElement.lang = code;

    document.querySelectorAll('[data-lang-btn]').forEach((btn) => {
      const active = btn.getAttribute('data-lang-btn') === code;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };

  const setLang = (code) => {
    if (!TRANSLATIONS[code]) return;
    remember(code);
    apply(code);
    window.dispatchEvent(new CustomEvent('langchange', { detail: { lang: code } }));
  };

  document.addEventListener('click', (event) => {
    const btn = event.target.closest && event.target.closest('[data-lang-btn]');
    if (!btn) return;
    setLang(btn.getAttribute('data-lang-btn'));
  });

  apply(current());

  // La navegación sin recarga reemplaza el <main>, no la cabecera,
  // pero los textos del pie y del contenido cambian de página.
  document.addEventListener('page:change', () => apply(current()));

  window.setLang = setLang;
  window.getLang = current;
})();
