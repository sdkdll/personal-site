/* ============================================================
   sdk.dll — Selector de idioma
   Persiste la eleccion en localStorage y actualiza la pagina.
   ============================================================ */

(() => {
  "use strict";

  const { TRANSLATIONS } = window.I18N || {};
  const LANGUAGES = [ { code: 'en', label: 'EN', name: 'English' }, { code: 'es', label: 'ES', name: 'Español' }, { code: 'pt', label: 'PT', name: 'Português' }, { code: 'fr', label: 'FR', name: 'Français' } ];
  const DEFAULT_LANG = 'en';
  if (!TRANSLATIONS) return;

  const STORAGE_KEY = 'sdkdll-lang';

  const getStored = () => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  };

  const setStored = (code) => {
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch { /* modo privado */ }
  };

  /** Idioma del navegador como sugerencia */
  const browserLang = () => {
    const nav = (navigator.language || 'en').toLowerCase().split('-')[0];
    return TRANSLATIONS[nav] ? nav : null;
  };

  const current = () => {
    const stored = getStored();
    if (stored && TRANSLATIONS[stored]) return stored;
    const nav = browserLang();
    return nav || DEFAULT_LANG;
  };

  const apply = (code) => {
    const dict = TRANSLATIONS[code] || TRANSLATIONS[DEFAULT_LANG];

    // Elementos con data-i18n
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) el.textContent = dict[key];
    });

    // Atributos (placeholder, title, aria-label, content)
    document.querySelectorAll('[data-i18n-attr]').forEach((el) => {
      const spec = el.getAttribute('data-i18n-attr'); // "placeholder:key" | "title:key"
      const [attr, key] = spec.split(':');
      if (dict[key]) el.setAttribute(attr, dict[key]);
    });

    // <html lang>
    document.documentElement.lang = code;

    // Botones del selector
    document.querySelectorAll('[data-lang-btn]').forEach((b) => {
      const active = b.getAttribute('data-lang-btn') === code;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    // Aviso de cambio
    const note = document.getElementById('lang-note');
    if (note) {
      const name = (LANGUAGES.find((l) => l.code === code) || {}).name || code;
      note.textContent = name;
    }
  };

  const setLang = (code) => {
    if (!TRANSLATIONS[code]) return;
    setStored(code);
    apply(code);
    window.dispatchEvent(new CustomEvent('langchange', { detail: { lang: code } }));
  };

  // Botones
  document.querySelectorAll('[data-lang-btn]').forEach((btn) => {
    btn.addEventListener('click', () => setLang(btn.getAttribute('data-lang-btn')));
  });

  // Menú desplegable
  const toggle = document.getElementById('lang-toggle');
  const menu = document.getElementById('lang-menu');
  const label = document.getElementById('lang-current');

  if (toggle && menu) {
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = menu.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    document.addEventListener('click', (e) => {
      if (!menu.contains(e.target) && !toggle.contains(e.target)) {
        menu.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        menu.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // Inicializar
  const lang = current();
  apply(lang);
  if (label) {
    const found = LANGUAGES.find((l) => l.code === lang);
    label.textContent = found ? found.label : lang.toUpperCase();
  }

  // Al cambiar de pagina (sin recarga) hay que re-aplicar los textos
  document.addEventListener('page:change', () => apply(current()));

  window.setLang = setLang;
  window.getLang = current;
})();

