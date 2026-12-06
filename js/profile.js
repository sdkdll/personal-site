/* ============================================================
   sdk.dll - Lanyard presence (Discord)
   - Home: avatar, name, status, custom activity, KV chips
   - Bio: avatar + name sync
   ============================================================ */

(() => {
  "use strict";

  let el = {};

  function bind() {
    el = {
      profile: document.getElementById('discord-profile'),
      avatar: document.getElementById('discord-avatar'),
      name: document.getElementById('discord-name'),
      tag: document.getElementById('discord-tag'),
      status: document.getElementById('discord-status'),
      statusDot: document.getElementById('discord-status-dot'),
      activity: document.getElementById('discord-activity'),
      kvChips: document.getElementById('kv-chips'),
      bioAvatar: document.getElementById('bio-avatar'),
      bioAvatarWrap: document.getElementById('bio-avatar-wrap'),
      bioName: document.getElementById('bio-name')
    };
    return el;
  }

  bind();
  const IS_BIO_PAGE = () => !!el.bioAvatar;
  if (!el.profile && !IS_BIO_PAGE()) return;

  const STATUS_LABEL = {
    online: 'nowplaying.online',
    idle: 'nowplaying.idle',
    dnd: 'nowplaying.dnd',
    offline: 'nowplaying.offline',
    invisible: 'nowplaying.offline'
  };

  const STATUS_COLOR = {
    online: '#34c759',
    idle: '#ff9f0a',
    dnd: '#ff3b30',
    offline: '#8e8e93',
    invisible: '#8e8e93'
  };

  function t(key, fallback) {
    const dict = window.I18N && window.I18N.TRANSLATIONS;
    if (!dict) return fallback;
    const lang = (window.getLang && window.getLang()) || 'en';
    return (dict[lang] && dict[lang][key]) || (dict.en && dict.en[key]) || fallback;
  }

  let last = null;

  function unsk(node) {
    if (!node) return;
    node.classList.remove('sk', 'sk-line', 'sk-round');
  }

  function markImageLoaded(img) {
    if (!img) return;
    const done = () => {
      img.classList.add('is-loaded');
      if (img.parentElement) img.parentElement.classList.add('is-loaded');
    };
    if (img.complete && img.naturalWidth > 0) { done(); return; }
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  }

  const LOAD_TIMEOUT = 8000;
  const loadingTimer = setTimeout(() => {
    if (last) return;
    document.querySelectorAll('.sk').forEach(unsk);
    if (el.profile) el.profile.style.display = '';
  }, LOAD_TIMEOUT);

  function setImage(container, url, alt) {
    if (!container || !url) return;
    container.textContent = '';
    const img = document.createElement('img');
    img.src = url;
    img.alt = alt || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    container.appendChild(img);
  }

  function render(data) {
    const hasProfile = data && data.profile && data.profile.userId;
    const p = data && data.profile ? data.profile : null;

    if (IS_BIO_PAGE()) {
      if (p && p.avatarUrl && el.bioAvatar && el.bioAvatar.getAttribute('src') !== p.avatarUrl) {
        el.bioAvatar.src = p.avatarUrl;
        el.bioAvatar.alt = `Avatar de ${p.username || 'sdk.dll'}`;
        markImageLoaded(el.bioAvatar);
      }
      if (p && el.bioName) el.bioName.textContent = p.globalName || p.username || 'sdk.dll';
      if (el.bioAvatar) markImageLoaded(el.bioAvatar);
      return;
    }

    if (!hasProfile) {
      document.querySelectorAll('.sk').forEach(unsk);
      if (el.status) el.status.textContent = t('nowplaying.offline', 'Offline');
      return;
    }

    last = data;
    clearTimeout(loadingTimer);

    if (!el.profile) return;
    el.profile.style.display = '';
    unsk(el.avatar); unsk(el.name); unsk(el.tag); unsk(el.status);

    el.name.textContent = p.globalName || p.username || 'sdk.dll';
    el.tag.textContent = (p.discriminator && p.discriminator !== '0')
      ? `@${p.username}#${p.discriminator}`
      : `@${p.username || 'sdk.dll'}`;

    setImage(el.avatar, p.avatarUrl, `Avatar de ${p.username || 'sdk.dll'}`);

    const status = data.status || 'offline';
    const color = STATUS_COLOR[status] || STATUS_COLOR.offline;
    if (el.status) el.status.textContent = t(STATUS_LABEL[status] || '', STATUS_LABEL[status] || 'Offline');
    if (el.statusDot) {
      el.statusDot.style.background = color;
      el.statusDot.style.boxShadow = `0 0 0 4px ${color}22`;
    }

    renderActivity(data);
    renderKv(data.kv);
  }

  function renderActivity(data) {
    if (!el.activity) return;
    const textNode = el.activity.querySelector('.status-text');
    const custom = data && data.customStatus ? String(data.customStatus).trim() : '';
    const activity = data && data.activity ? data.activity : null;

    let label = '';
    if (custom) {
      label = custom;
    } else if (activity) {
      const parts = [activity.name, activity.details, activity.state].filter(Boolean);
      label = parts.join(' · ');
    }

    if (label) {
      el.activity.style.display = 'flex';
      if (textNode) textNode.textContent = label;
    } else {
      el.activity.style.display = 'none';
      if (textNode) textNode.textContent = '';
    }
  }

  function renderKv(kv) {
    if (!el.kvChips) return;
    const entries = Object.entries(kv || {}).filter(([, v]) => v !== null && v !== undefined && v !== '');
    if (!entries.length) {
      el.kvChips.style.display = 'none';
      el.kvChips.textContent = '';
      return;
    }
    el.kvChips.style.display = 'flex';
    el.kvChips.textContent = '';
    entries.forEach(([key, value]) => {
      const chip = document.createElement('span');
      chip.className = 'kv-chip';
      chip.textContent = `${key}: ${value}`;
      el.kvChips.appendChild(chip);
    });
  }

  async function poll() {
    try {
      const res = await fetch('/api/profile', { credentials: 'same-origin' });
      if (res.ok) render(await res.json());
    } catch (e) { /* silent */ }
  }

  document.addEventListener('page:change', () => {
    bind();
    document.querySelectorAll('.sk').forEach(unsk);
    if (last) render(last);
    else poll();
  });

  poll();
  setInterval(poll, 5000);
})();

