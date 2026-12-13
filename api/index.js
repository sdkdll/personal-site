/* ============================================================
   sdk.dll — Backend (unico archivo)
   - Sirve la API /api/profile y /api/kv
   - Los estaticos los sirve Vercel desde public/ (CDN)
   - En local, server.js monta express.static para servirlos

   Nota: todo vive en un solo archivo a proposito. Vercel
   convierte CADA archivo de api/ en una ruta, asi que un solo
   archivo evita exponer modulos internos como endpoints.
   ============================================================ */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const express = require('express');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const compression = require('compression');
const axios = require('axios');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3001;
const IS_PROD = process.env.NODE_ENV === 'production';
const IS_SERVERLESS = !!process.env.VERCEL;

const ROOT = path.join(__dirname, '..');

/* ============================================================
   LANYARD — presencia publica de Discord
   ============================================================ */
const LANYARD_API = 'https://api.lanyard.rest/v1/users';
const LANYARD_USER_ID = (process.env.LANYARD_USER_ID || '').trim();
const LANYARD_API_KEY = (process.env.LANYARD_API_KEY || '').trim();

const ACTIVITY_TYPE = {
  0: 'playing', 1: 'streaming', 2: 'listening',
  3: 'watching', 4: 'custom', 5: 'competing'
};

function lanyardAvatarUrl(user) {
  if (!user) return null;
  if (!user.avatar) {
    return `https://cdn.discordapp.com/embed/avatars/${Number(user.discriminator || 0) % 5}.png`;
  }
  const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}`;
}

function toMs(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value > 0 ? value : null;
  const num = Number(value);
  if (!Number.isNaN(num) && num > 0) return num;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function normalizeLanyard(payload) {
  const d = payload && payload.data;
  if (!d) return null;

  const user = d.discord_user || {};
  const custom = (d.activities || []).find(a => a.type === 4 || a.id === 'custom');
  const main = (d.activities || []).find(a => a.type !== 4 && a.id !== 'custom');

  let activity = null;

  if (main) {
    const start = toMs(main.timestamps?.start);
    const end = toMs(main.timestamps?.end);

    activity = {
      type: ACTIVITY_TYPE[main.type] || 'unknown',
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
        coverUrl: sp.album_art_url || sp.albumImage || activity.largeImageUrl || null,
        durationMs: sp.song_duration || (spStart && spEnd ? spEnd - spStart : null),
        startedAt: spStart
      };
    }
  }

  return {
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
    kv: d.kv || {},
    profile: {
      userId: user.id || '',
      username: user.username || '',
      globalName: user.global_name || user.display_name || user.username || '',
      discriminator: user.discriminator || '0',
      avatar: user.avatar || null,
      avatarUrl: lanyardAvatarUrl(user)
    },
    updatedAt: Date.now()
  };
}

async function getLanyardPresence() {
  if (!LANYARD_USER_ID) return null;
  try {
    const res = await axios.get(`${LANYARD_API}/${encodeURIComponent(LANYARD_USER_ID)}`, {
      timeout: 8000,
      headers: { Accept: 'application/json' }
    });
    return normalizeLanyard(res.data);
  } catch (err) {
    console.error('[lanyard] error:', err.response?.data?.error || err.message);
    return null;
  }
}

async function setLanyardKv(key, value) {
  if (!LANYARD_API_KEY || !LANYARD_USER_ID) {
    return { ok: false, error: 'Falta LANYARD_API_KEY o LANYARD_USER_ID' };
  }
  try {
    await axios.put(
      `${LANYARD_API}/${encodeURIComponent(LANYARD_USER_ID)}/kv/${encodeURIComponent(key)}`,
      String(value),
      {
        headers: { Authorization: LANYARD_API_KEY, 'Content-Type': 'text/plain' },
        timeout: 8000
      }
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.response?.data?.error || err.message };
  }
}

async function deleteLanyardKv(key) {
  if (!LANYARD_API_KEY || !LANYARD_USER_ID) {
    return { ok: false, error: 'Falta LANYARD_API_KEY o LANYARD_USER_ID' };
  }
  try {
    await axios.delete(
      `${LANYARD_API}/${encodeURIComponent(LANYARD_USER_ID)}/kv/${encodeURIComponent(key)}`,
      { headers: { Authorization: LANYARD_API_KEY }, timeout: 8000 }
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.response?.data?.error || err.message };
  }
}

/* ============================================================
   SEGURIDAD
   ============================================================ */
const OWNER_TOKEN = process.env.OWNER_TOKEN || crypto.randomBytes(32).toString('base64url');
app.ownerToken = OWNER_TOKEN;
app.ownerTokenEphemeral = !process.env.OWNER_TOKEN;

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function isOwner(req) {
  const header = req.get('x-owner-token');
  if (header) return safeEqual(header, OWNER_TOKEN);
  const auth = req.get('authorization');
  if (auth && auth.startsWith('Bearer ')) {
    return safeEqual(auth.slice(7).trim(), OWNER_TOKEN);
  }
  return false;
}

app.disable('x-powered-by');
app.disable('etag');
app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https://cdn.discordapp.com"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      manifestSrc: ["'self'"],
      workerSrc: ["'self'"],
      frameSrc: ["'none'"],
      mediaSrc: ["'self'"],
      upgradeInsecureRequests: IS_PROD ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: IS_PROD ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false
}));

app.use((req, res, next) => {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Permissions-Policy',
    'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), compute-pressure=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.removeHeader('X-Powered-By');
  res.removeHeader('Server');
  next();
});

app.use(compression());
app.use(express.json({ limit: '8kb', strict: true }));
app.use(express.urlencoded({ extended: false, limit: '8kb' }));

app.use((req, res, next) => {
  if (!['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD, POST, PUT, DELETE, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  next();
});

const globalLimiter = rateLimit({
  windowMs: 60 * 1000, max: 300,
  standardHeaders: true, legacyHeaders: false
});
const apiLimiter = rateLimit({
  windowMs: 60 * 1000, max: 90,
  standardHeaders: true, legacyHeaders: false
});
const ownerLimiter = rateLimit({
  windowMs: 60 * 1000, max: 10,
  standardHeaders: true, legacyHeaders: false
});
app.use(globalLimiter);

/* ---------- Rutas bloqueadas + allowlist de la API ---------- */
const BLOCKED_PATHS = [
  '/server', '/api-docs', '/debug', '/env', '/config', '/metrics',
  '/node_modules', '/.git', '/.env', '/.vercel', '/package.json',
  '/data', '/presence', '/scripts', '/public', '/lib'
];

const BLOCKED_EXTENSIONS = /\.(env|bat|cmd|ps1|sh|key|pem|crt|cer|config|json|lock|md|txt|yml|yaml|log|ini|conf|bak|tmp|sql|db|sqlite|map)$/i;

const API_ALLOWED = /^\/api\/(profile|kv\/[a-z0-9_]{1,255}|health)$/;

/* Archivos publicos de metadatos: los necesitan los buscadores y los
   agentes de IA, asi que no pasan por el bloqueo de extensiones. */
const PUBLIC_FILES = new Set([
  '/robots.txt',
  '/sitemap.xml',
  '/llms.txt',
  '/manifest.json'
]);

app.use((req, res, next) => {
  let url;
  try {
    url = decodeURIComponent(req.path).toLowerCase();
  } catch {
    return res.status(400).json({ error: 'Bad request' });
  }

  if (PUBLIC_FILES.has(url)) return next();

  if (BLOCKED_PATHS.some((p) => url === p || url.startsWith(p + '/'))) {
    return res.status(404).json({ error: 'Not found' });
  }
  if (url.startsWith('/api/') && !API_ALLOWED.test(url)) {
    return res.status(404).json({ error: 'Not found' });
  }
  if (url.includes('..') || url.includes('\\') || url.includes('\0')) {
    return res.status(400).json({ error: 'Bad request' });
  }
  if (url.split('/').some((seg) => seg.startsWith('.'))) {
    return res.status(404).json({ error: 'Not found' });
  }
  if (BLOCKED_EXTENSIONS.test(url) && !url.startsWith('/assets/')) {
    return res.status(404).json({ error: 'Not found' });
  }
  next();
});

/* ---------- Estaticos (solo local; en Vercel los sirve el CDN) ----------
   Si ya existe public/ se sirve eso, que es exactamente lo que se
   despliega (HTML con la lista de repos inyectada y assets versionados). */
const STATIC_ROOT = fs.existsSync(path.join(ROOT, 'public')) ? path.join(ROOT, 'public') : ROOT;

if (!IS_SERVERLESS) {
  app.use(express.static(STATIC_ROOT, {
    dotfiles: 'ignore',
    index: 'index.html',
    extensions: ['html'],
    redirect: false,
    maxAge: IS_PROD ? '1h' : 0,
    setHeaders: (res, filePath) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.removeHeader('ETag');
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-store');
    }
  }));
}

/* ============================================================
   API
   ============================================================ */
app.get('/health', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ status: 'ok' });
});

let profileCache = { data: null, ts: 0 };
const CACHE_MS = 3000;

app.get('/api/profile', apiLimiter, async (req, res) => {
  const now = Date.now();
  if (now - profileCache.ts > CACHE_MS) {
    try {
      profileCache = { data: await getLanyardPresence(), ts: now };
    } catch {
      profileCache = { data: null, ts: now };
    }
  }
  res.set('Cache-Control', 'no-store');

  const data = profileCache.data || {
    status: 'offline', customStatus: null, activity: null, kv: {}, profile: null
  };

  // Las claves privadas (las que empiezan por "_") solo salen para el
  // propietario. El resto de visitors ven unicamente lo publico, y la
  // comprobacion se hace en el servidor en cada peticion.
  const owner = isOwner(req);
  const kv = data.kv || {};
  const visible = owner
    ? kv
    : Object.fromEntries(Object.entries(kv).filter(([k]) => !k.startsWith('_')));

  res.json({ ...data, kv: visible });
});

/* Lectura de una clave concreta: solo el propietario */
app.get('/api/kv/:key', ownerLimiter, async (req, res) => {
  if (!isOwner(req)) return res.status(403).json({ error: 'Forbidden' });

  const key = String(req.params.key || '');
  if (!/^[a-zA-Z0-9_]{1,255}$/.test(key)) {
    return res.status(400).json({ error: 'Invalid key' });
  }

  if (!profileCache.data || Date.now() - profileCache.ts > CACHE_MS) {
    profileCache = { data: await getLanyardPresence(), ts: Date.now() };
  }

  const kv = (profileCache.data && profileCache.data.kv) || {};
  res.json({ key, value: Object.prototype.hasOwnProperty.call(kv, key) ? kv[key] : null });
});

app.put('/api/kv/:key', ownerLimiter, async (req, res) => {
  if (!isOwner(req)) return res.status(403).json({ error: 'Forbidden' });

  const key = String(req.params.key || '');
  if (!/^[a-zA-Z0-9_]{1,255}$/.test(key)) {
    return res.status(400).json({ error: 'Invalid key' });
  }

  const raw = (req.body && typeof req.body === 'object' && 'value' in req.body)
    ? req.body.value : req.body;
  const value = String(raw == null ? '' : raw);

  if (!value) return res.status(400).json({ error: 'Empty value' });
  if (value.length > 30000) return res.status(413).json({ error: 'Value too long' });
  // Sin caracteres de control (se permiten salto de linea y tabulador)
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value)) {
    return res.status(400).json({ error: 'Invalid characters' });
  }

  const result = await setLanyardKv(key, value);
  if (!result.ok) return res.status(400).json({ error: 'Could not write KV' });

  profileCache.ts = 0;
  res.json({ ok: true, key });
});

app.delete('/api/kv/:key', ownerLimiter, async (req, res) => {
  if (!isOwner(req)) return res.status(403).json({ error: 'Forbidden' });

  const key = String(req.params.key || '');
  if (!/^[a-zA-Z0-9_]{1,255}$/.test(key)) {
    return res.status(400).json({ error: 'Invalid key' });
  }

  const result = await deleteLanyardKv(key);
  if (!result.ok) return res.status(400).json({ error: 'Could not delete KV' });

  profileCache.ts = 0;
  res.json({ ok: true, key });
});

/* ---------- 404 y errores ----------
   En local, una ruta desconocida que pide HTML devuelve 404.html, igual
   que hacen Cloudflare y Vercel. La API siempre responde JSON. */
app.use((req, res) => {
  const wantsHtml = req.method === 'GET'
    && !req.path.startsWith('/api')
    && (req.accepts(['html', 'json']) === 'html');

  if (wantsHtml) {
    const file = path.join(STATIC_ROOT, '404.html');
    if (fs.existsSync(file)) return res.status(404).sendFile(file);
  }
  return res.status(404).json({ error: 'Not found' });
});
app.use((err, req, res, next) => {
  console.error('[error]', err && err.message);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
