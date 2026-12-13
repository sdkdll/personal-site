/* ============================================================
   sdk.dll — Presencia
   Una línea: estado y qué está haciendo. Sin portadas ni barras.
   Los datos salen de /api/profile (Lanyard, cacheado en KV).
   ============================================================ */

(() => {
  'use strict';

  const POLL_MS = 15000;
  const GIVE_UP_MS = 8000;

  const STATUS_KEY = {
    online: 'presence.online',
    idle: 'presence.idle',
    dnd: 'presence.dnd',
    offline: 'presence.offline',
    invisible: 'presence.offline'
  };

  const ACT_KEY = {
    playing: 'act.playing',
    listening: 'act.listening',
    watching: 'act.watching',
    streaming: 'act.streaming',
    competing: 'act.competing'
  };

  const t = (key, fallback) => {
    const dict = window.I18N && window.I18N.TRANSLATIONS;
    if (!dict || !key) return fallback;
    const lang = (window.getLang && window.getLang()) || 'es';
    return (dict[lang] && dict[lang][key]) || (dict.es && dict.es[key]) || fallback;
  };

  let last = null;
  let timer = 0;

  const nodes = () => ({
    dot: document.getElementById('profile-dot'),
    status: document.getElementById('profile-status'),
    avatar: document.getElementById('profile-avatar'),
    name: document.getElementById('profile-name'),
    handle: document.getElementById('profile-handle'),
    activity: document.getElementById('profile-activity')
  });

  const unskeleton = () => {
    document.querySelectorAll('.sk').forEach((n) => n.classList.remove('sk'));
  };

  /** Una sola línea con lo que esté pasando */
  const activityLine = (data) => {
    const activity = data && data.activity;
    if (!activity) return data && data.customStatus ? data.customStatus : t('presence.none', '—');

    const verb = t(ACT_KEY[activity.type], '');

    if (activity.spotify) {
      const song = activity.spotify.song || activity.name || '';
      const artist = activity.spotify.artist || '';
      const pair = artist ? `${song} — ${artist}` : song;
      return verb ? `${verb} · ${pair}` : pair;
    }

    const name = activity.name || '';
    const detail = activity.state || activity.details || '';
    const body = detail ? `${name} · ${detail}` : name;
    return verb ? `${verb} · ${body}` : body;
  };

  const render = (data) => {
    const el = nodes();
    if (!el.dot && !el.avatar) return;

    const status = (data && data.status) || 'offline';
    const profile = (data && data.profile) || {};

    if (el.dot) {
      el.dot.className = 'dot is-' + status;
    }

    if (el.status) {
      el.status.classList.remove('sk');
      el.status.textContent = t(STATUS_KEY[status], status);
      el.status.title = '';
    }

    if (el.avatar && profile.avatarUrl) {
      const current = el.avatar.querySelector('img');
      if (!current || current.getAttribute('src') !== profile.avatarUrl) {
        el.avatar.textContent = '';
        const img = document.createElement('img');
        img.src = profile.avatarUrl;
        img.alt = profile.username ? '@' + profile.username : 'sdk.dll';
        img.width = 44;
        img.height = 44;
        img.loading = 'lazy';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        el.avatar.appendChild(img);
      }
    }

    if (el.name && (profile.globalName || profile.username)) {
      el.name.textContent = profile.globalName || profile.username;
    }

    if (el.handle && profile.username) {
      el.handle.textContent = '@' + profile.username;
    }

    if (el.activity) {
      el.activity.textContent = activityLine(data);
    }
  };

  const fail = () => {
    clearTimeout(timer);
    unskeleton();
    const el = nodes();
    if (el.dot) el.dot.className = 'dot is-offline';
    if (el.status) el.status.textContent = t('presence.offline', '—');
    if (el.activity) el.activity.textContent = t('presence.none', '—');
  };

  const poll = async () => {
    const kill = setTimeout(() => {
      if (!last) fail();
    }, GIVE_UP_MS);

    try {
      const res = await fetch('/api/profile', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' }
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      last = await res.json();
      render(last);
    } catch {
      if (!last) fail();
    } finally {
      clearTimeout(kill);
    }
  };

  if (!document.getElementById('profile-dot') && !document.getElementById('profile-avatar')) return;

  poll();
  setInterval(poll, POLL_MS);

  // Al cambiar de idioma se repinta la línea con lo último que llegó
  window.addEventListener('langchange', () => {
    if (last) render(last);
  });

  // La navegación sin recarga reemplaza el <main>
  document.addEventListener('page:change', () => {
    if (last) render(last);
    else poll();
  });
})();
