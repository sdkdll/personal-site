/* ============================================================
   sdk.dll — Comportamiento de la página
   Tres cosas: marcar el enlace activo, reloj local y año del pie.
   Nada de animaciones de entrada ni fondos animados.
   ============================================================ */

(() => {
  'use strict';

  /* ---------- Enlace activo ---------- */
  const cleanPath = (value) => {
    if (!value) return '/';
    if (value === '/' || value === '/index.html') return '/';
    return value.replace(/\.html?$/i, '').replace(/\/+$/, '');
  };

  const markActive = () => {
    const path = cleanPath(window.location.pathname);

    document.querySelectorAll('.pages a').forEach((a) => {
      const href = a.getAttribute('href') || '';
      let target = '/';
      try {
        target = cleanPath(new URL(href, window.location.href).pathname);
      } catch {
        target = '/';
      }
      if (target === path) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  };

  /* ---------- Reloj local ---------- */
  const clock = document.getElementById('clock');
  const timeFormat = new Intl.DateTimeFormat('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });

  const tick = () => {
    const node = document.getElementById('clock');
    if (!node) return;
    node.textContent = timeFormat.format(new Date());
  };

  if (clock) {
    tick();
    setInterval(tick, 1000);
  }

  /* ---------- Año del pie ---------- */
  const setYear = () => {
    document.querySelectorAll('#year').forEach((node) => {
      node.textContent = String(new Date().getFullYear());
    });
  };

  document.addEventListener('DOMContentLoaded', () => {
    markActive();
    setYear();
  });

  document.addEventListener('page:change', () => {
    markActive();
    setYear();
  });
})();
