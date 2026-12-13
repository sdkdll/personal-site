/* ============================================================
   sdk.dll — Cloudflare Pages Function (backend)
   Rutas:
     GET    /api/profile       -> presencia publica de Lanyard
     GET    /api/health        -> health check
     PUT    /api/kv/:key       -> escribe en el KV de Lanyard (solo owner)
     DELETE /api/kv/:key       -> borra del KV de Lanyard (solo owner)

   Secrets (configurar en el dashboard de Cloudflare):
     LANYARD_USER_ID, LANYARD_API_KEY, OWNER_TOKEN
   ============================================================ */

const LANYARD_API = 'https://api.lanyard.rest/v1/users';

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': 'no-store'
};

/** Respuesta JSON con cabeceras de seguridad */
function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...SECURITY_HEADERS, ...extra }
  });
}

/** Comparacion en tiempo constante (timing-safe) */
function safeEqual(a, b) {
  const enc = new TextEncoder();
  const bufA = enc.encode(String(a || ''));
  const bufB = enc.encode(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) diff |= bufA[i] ^ bufB[i];
  return diff === 0;
}

/** Verifica el token de propietario (header o Bearer) */
function isOwner(request, env) {
  if (!env.OWNER_TOKEN) return false;
  const header = request.headers.get('x-owner-token');
  if (header && safeEqual(header, env.OWNER_TOKEN)) return true;
  const auth = request.headers.get('authorization');
  if (auth && auth.startsWith('Bearer ')) {
    return safeEqual(auth.slice(7).trim(), env.OWNER_TOKEN);
  }
  return false;
}

/** Rate limit simple por IP usando el isolate (best-effort) */
const hits = new Map();
function rateLimited(ip, max = 60, windowMs = 60000) {
  if (!ip) return false;
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now > entry.reset) {
    hits.set(ip, { count: 1, reset: now + windowMs });
    return false;
  }
  entry.count++;
  // Limpieza periodica para no crecer sin limite
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  }
  return entry.count > max;
}

/** Presencia publica de Lanyard.
    `owner` decide si se devuelven tambien las claves privadas (las que
    empiezan por "_"). La comprobacion se hace en el servidor, en cada
    peticion, nunca en el cliente. */
async function getProfile(env, owner) {
  if (!env.LANYARD_USER_ID) {
    return json({
      status: 'offline', customStatus: null, activity: null,
      kv: {}, profile: null
    });
  }

  try {
    const res = await fetch(
      `${LANYARD_API}/${encodeURIComponent(env.LANYARD_USER_ID)}`,
      { headers: { Accept: 'application/json' } }
    );

    if (!res.ok) throw new Error(`Lanyard ${res.status}`);

    const payload = await res.json();
    const d = payload && payload.data;
    if (!d) throw new Error('Respuesta vacia');

    const user = d.discord_user || {};
    const activities = d.activities || [];

    const custom = activities.find(a => a.type === 4 || a.id === 'custom');
    const main = activities.find(a => a.type !== 4 && a.id !== 'custom');

    const toMs = (v) => {
      if (v === null || v === undefined) return null;
      if (typeof v === 'number') return v > 0 ? v : null;
      const n = Number(v);
      if (!Number.isNaN(n) && n > 0) return n;
      const p = Date.parse(v);
      return Number.isNaN(p) ? null : p;
    };

    const TYPES = { 0: 'playing', 1: 'streaming', 2: 'listening', 3: 'watching', 4: 'custom', 5: 'competing' };

    let activity = null;
    if (main) {
      const start = toMs(main.timestamps?.start);
      const end = toMs(main.timestamps?.end);

      activity = {
        type: TYPES[main.type] || 'unknown',
        rawType: main.type,
        name: main.name,
        state: main.state || null,
        details: main.details || null,
        url: main.url || null,
        largeImageUrl: main.assets?.large_image_url || null,
        smallImageUrl: main.assets?.small_image_url || null,
        startTimestamp: start,
        endTimestamp: end
      };

      const sp = d.spotify;
      if (sp && (d.listening_to_spotify || main.name === 'Spotify')) {
        const spStart = toMs(sp.timestamps?.start) ?? start;
        const spEnd = toMs(sp.timestamps?.end) ?? end;
        activity.spotify = {
          song: sp.song || main.details || main.state || '',
          artist: sp.artist || main.state || '',
          album: sp.album || null,
          coverUrl: sp.album_art_url || activity.largeImageUrl || null,
          durationMs: sp.song_duration || (spStart && spEnd ? spEnd - spStart : null),
          startedAt: spStart
        };
      }
    }

    const avatar = user.avatar;
    const avatarUrl = avatar
      ? `https://cdn.discordapp.com/avatars/${user.id}/${avatar}.${avatar.startsWith('a_') ? 'gif' : 'png'}`
      : `https://cdn.discordapp.com/embed/avatars/${Number(user.discriminator || 0) % 5}.png`;

    const kv = d.kv || {};
    const visibleKv = owner
      ? kv
      : Object.fromEntries(Object.entries(kv).filter(([k]) => !k.startsWith('_')));

    return json({
      status: d.discord_status || 'offline',
      customStatus: custom ? (custom.state || custom.name || null) : null,
      activity,
      listeningToSpotify: !!d.listening_to_spotify,
      activeOn: {
        desktop: !!d.active_on_discord_desktop,
        mobile: !!d.active_on_discord_mobile,
        web: !!d.active_on_discord_web,
        vr: !!d.active_on_discord_vr
      },
      kv: visibleKv,
      profile: {
        userId: user.id || '',
        username: user.username || '',
        globalName: user.global_name || user.display_name || user.username || '',
        discriminator: user.discriminator || '0',
        avatar: avatar || null,
        avatarUrl
      },
      updatedAt: Date.now()
    });
  } catch (err) {
    console.error('[lanyard]', err.message);
    return json({
      status: 'offline', customStatus: null, activity: null,
      kv: {}, profile: null
    });
  }
}

/** Escribe en el KV store de Lanyard */
async function setKv(env, key, value) {
  if (!env.LANYARD_API_KEY || !env.LANYARD_USER_ID) {
    return json({ error: 'KV no configurado' }, 503);
  }
  try {
    const res = await fetch(
      `${LANYARD_API}/${encodeURIComponent(env.LANYARD_USER_ID)}/kv/${encodeURIComponent(key)}`,
      {
        method: 'PUT',
        headers: { Authorization: env.LANYARD_API_KEY, 'Content-Type': 'text/plain' },
        body: String(value)
      }
    );
    if (!res.ok) return json({ error: 'No se pudo escribir' }, 400);
    return json({ ok: true, key });
  } catch (err) {
    console.error('[kv]', err.message);
    return json({ error: 'Error de Lanyard' }, 400);
  }
}

/** Borra del KV store de Lanyard */
async function deleteKv(env, key) {
  if (!env.LANYARD_API_KEY || !env.LANYARD_USER_ID) {
    return json({ error: 'KV no configurado' }, 503);
  }
  try {
    const res = await fetch(
      `${LANYARD_API}/${encodeURIComponent(env.LANYARD_USER_ID)}/kv/${encodeURIComponent(key)}`,
      { method: 'DELETE', headers: { Authorization: env.LANYARD_API_KEY } }
    );
    if (!res.ok) return json({ error: 'No se pudo borrar' }, 400);
    return json({ ok: true, key });
  } catch (err) {
    console.error('[kv]', err.message);
    return json({ error: 'Error de Lanyard' }, 400);
  }
}

/* ============================================================
   Handler principal
   ============================================================ */
export async function onRequest(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);
  const segments = (params.path || []).filter(Boolean);

  // Solo permitimos metodos seguros
  if (!['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS'].includes(request.method)) {
    return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, HEAD, PUT, DELETE, OPTIONS' });
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: SECURITY_HEADERS });
  }

  // Rate limit por IP
  const ip = request.headers.get('CF-Connecting-IP');
  if (rateLimited(ip, 60, 60000)) {
    return json({ error: 'Demasiadas peticiones' }, 429, { 'Retry-After': '60' });
  }

  // GET /api/health
  if (request.method === 'GET' && segments[0] === 'health') {
    return json({ status: 'ok' });
  }

  // GET /api/profile  (tambien /api y /api/)
  if (request.method === 'GET' && (segments.length === 0 || segments[0] === 'profile')) {
    return getProfile(env, isOwner(request, env));
  }

  // GET /api/kv/:key  (solo el propietario)
  if (request.method === 'GET' && segments[0] === 'kv' && segments[1]) {
    if (!isOwner(request, env)) return json({ error: 'Forbidden' }, 403);

    const key = segments[1];
    if (!/^[a-zA-Z0-9_]{1,255}$/.test(key)) return json({ error: 'Invalid key' }, 400);

    if (!env.LANYARD_USER_ID) return json({ key, value: null });
    try {
      const res = await fetch(
        `${LANYARD_API}/${encodeURIComponent(env.LANYARD_USER_ID)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) throw new Error(`Lanyard ${res.status}`);
      const payload = await res.json();
      const kv = (payload && payload.data && payload.data.kv) || {};
      const has = Object.prototype.hasOwnProperty.call(kv, key);
      return json({ key, value: has ? kv[key] : null });
    } catch (err) {
      console.error('[kv]', err.message);
      return json({ error: 'Could not read KV' }, 400);
    }
  }

  // PUT /api/kv/:key
  if (request.method === 'PUT' && segments[0] === 'kv' && segments[1]) {
    if (!isOwner(request, env)) return json({ error: 'Forbidden' }, 403);

    const key = segments[1];
    if (!/^[a-zA-Z0-9_]{1,255}$/.test(key)) return json({ error: 'Invalid key' }, 400);

    let value;
    try {
      const body = await request.json();
      value = body && typeof body === 'object' && 'value' in body ? body.value : body;
    } catch {
      value = await request.text();
    }

    const clean = String(value == null ? '' : value);
    if (!clean) return json({ error: 'Empty value' }, 400);
    if (clean.length > 30000) return json({ error: 'Value too long' }, 413);
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(clean)) {
      return json({ error: 'Invalid characters' }, 400);
    }

    return setKv(env, key, clean);
  }

  // DELETE /api/kv/:key
  if (request.method === 'DELETE' && segments[0] === 'kv' && segments[1]) {
    if (!isOwner(request, env)) return json({ error: 'Forbidden' }, 403);
    const key = segments[1];
    if (!/^[a-zA-Z0-9_]{1,255}$/.test(key)) return json({ error: 'Invalid key' }, 400);
    return deleteKv(env, key);
  }

  return json({ error: 'Not found' }, 404);
}
