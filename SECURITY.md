# 🔐 Seguridad — sdk.dll Personal Site

Producción: **https://sdk-dll.pages.dev** (Cloudflare Pages)

---

## ✅ Auditoría aplicada (20 hallazgos)

| # | Vulnerabilidad | Severidad | Estado |
|---|---|---|---|
| 1 | Archivos del servidor expuestos (`/server/*.js`, `.env`, `package.json`) | 🔴 Crítica | ✅ Bloqueados |
| 2 | `node_modules` accesible públicamente | 🔴 Crítica | ✅ Bloqueado |
| 3 | Secretos en el frontend | 🔴 Crítica | ✅ Solo en el servidor (env vars de Cloudflare) |
| 4 | Path traversal (`../`) | 🔴 Crítica | ✅ Bloqueado (400/404) |
| 5 | CSP permisiva (`unsafe-inline` en estilos) | 🟠 Alta | ✅ Eliminada — 0 estilos inline |
| 6 | Sin rate limiting (DoS) | 🟠 Alta | ✅ 3 niveles (global/API/owner) + WAF |
| 7 | Token owner comparable con `===` (timing attack) | 🟠 Alta | ✅ `timingSafeEqual` en Node, loop constante en Workers |
| 8 | Token owner admitido por query string | 🟠 Alta | ✅ Solo por header (`x-owner-token` / Bearer) |
| 9 | Token owner efímero | 🟠 Alta | ✅ `OWNER_TOKEN` en Cloudflare Pages Secrets |
| 10 | `X-Powered-By` / `Server` | 🟡 Media | ✅ Eliminados |
| 11 | Métodos HTTP peligrosos (TRACE, PROPFIND…) | 🟡 Media | ✅ 405 + WAF de Cloudflare |
| 12 | Sin límite de body | 🟡 Media | ✅ 8 KB |
| 13 | Error handler filtrando stack traces | 🟡 Media | ✅ Respuesta genérica |
| 14 | `/health` filtrando el entorno | 🟡 Media | ✅ Solo `{"status":"ok"}` |
| 15 | `.gitignore` incompleto | 🟡 Media | ✅ + `.vercel/`, `data/`, `*.pem`, `*.key` |
| 16 | Dependencias no usadas | 🟡 Media | ✅ `express-session` eliminada |
| 17 | Sin compresión | 🟢 Baja | ✅ Gzip |
| 18 | Clickjacking | 🟠 Alta | ✅ `X-Frame-Options: DENY` + `frame-ancestors 'none'` |
| 19 | CSRF / session hijacking | 🟢 N/A | ✅ No hay cookies ni sesiones |
| 20 | Código fuente en el bundle | 🟠 Alta | ✅ Backend aislado en `functions/` (no servido) |

---

## 🛡️ Capas de protección

### Capa 1 — Cloudflare Edge (gratis, plan free)
- DDoS protection
- Bot Fight Mode
- WAF rules (ver abajo)
- HTTPS automático + HSTS
- CDN global

### Capa 2 — Pages Function (`functions/api/[[path]].js`)
- Allowlist de la API: solo `/api/profile`, `/api/kv/:key`, `/api/health`
- Bloqueo de paths sensibles y dotfiles
- Bloqueo de path traversal
- Rate limit por IP (60/min)
- Token owner en tiempo constante, solo por header
- Validación estricta de la key del KV (`/^[a-zA-Z0-9_]{1,255}$/`)
- Límite de 30.000 chars en valores del KV
- Cabeceras de seguridad por respuesta

### Capa 3 — Cabeceras (`public/_headers`)
```
Content-Security-Policy: default-src 'self';base-uri 'self';object-src 'none';
  frame-ancestors 'none';form-action 'self';script-src 'self';script-src-attr 'none';
  style-src 'self';img-src 'self' data: https://cdn.discordapp.com https://i.scdn.co;
  connect-src 'self';font-src 'self';manifest-src 'self';worker-src 'self';
  upgrade-insecure-requests
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
X-DNS-Prefetch-Control: off
X-Permitted-Cross-Domain-Policies: none
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(),
  magnetometer=(), microphone=(), payment=(), usb=()
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
```

---

## 🔥 Activar el WAF de Cloudflare (5 min, gratis)

**Dashboard → tu cuenta → Security → WAF → Custom rules**

Crea estas 3 reglas:

| # | Campo | Valor | Acción |
|---|---|---|---|
| 1 | Expression | `http.request.uri.path matches "(?i)^/(server\|api/app\|api/lanyard\|scripts\|lib\|public)/"` | Block |
| 2 | Expression | `http.request.uri.path contains "/.env" or http.request.uri.path contains "/.git"` | Block |
| 3 | Expression | `http.request.method in {"TRACE" "TRACK" "PROPFIND" "DEBUG"}` | Block |

**Security → WAF → Rate limiting rules** (1 gratis en plan free):

| Campo | Valor |
|---|---|
| Expression | `http.request.uri.path starts_with "/api/"` |
| Requests | `60` |
| Period | `60` seconds |
| Action | Block |

**Security → Bots → Bot Fight Mode** → Activar

---

## 🌐 Entorno y despliegue

### Secrets en Cloudflare (Settings → Environment Variables)

| Variable | Estado |
|---|---|
| `LANYARD_USER_ID` | ✅ `502167514474610698` |
| `OWNER_TOKEN` | ✅ configurado |
| `LANYARD_API_KEY` | ⚪ opcional (solo para escribir en el KV) |

### Deploy

```powershell
cd my-personal-site
node scripts/build.cjs
wrangler pages deploy public --project-name sdk-dll --branch=main
```

### Local

```powershell
node server.js        # Express en http://localhost:3001
```

> El backend local (`api/index.js`) y el de Cloudflare (`functions/api/[[path]].js`)
> implementan la misma API con runtimes distintos (Node vs Workers).

---

## 🔑 Permisos del KV store

```powershell
curl -X PUT https://sdk-dll.pages.dev/api/kv/location `
  -H "Content-Type: application/json" `
  -H "x-owner-token: TU_OWNER_TOKEN" `
  -d '{"value":"Venezuela"}'
```

Aparece como chip 📍 en tu perfil.

---

## 🏠 Tu red local

**El sitio NO expone tu red.** El tráfico llega a los servidores de Cloudflare
y nunca toca tu router:

```
Visitante ──HTTPS──> Cloudflare Edge ──> Cloudflare Pages / Worker
                              │
                    tu router NO participa
                    tu PC NO participa
                    tu IP NO aparece
```

### Buenas prácticas en tu casa (independiente del sitio)

| Acción | Dónde |
|---|---|
| Desactiva UPnP | Router → WAN/NAT → UPnP → Off |
| No abras puertos | Nada de "80/443 → mi IP" |
| Firmware actualizado | Router → System Update |
| WPA3 + contraseña fuerte | Router → Wireless Security |
| Red de invitados para IoT | Router → Guest Network |
| DNS con filtro | Router → DNS → 1.1.1.1 o AdGuard |

---

## 🧠 Qué NO da seguridad (y por qué no lo hice)

| Técnica | Por qué no sirve |
|---|---|
| Ofuscar/cifrar el JS del frontend | Todo lo del navegador es público; se deshace en segundos |
| API key de Lanyard en el HTML | Se lee con F12 y se usa en tu nombre. Va en el servidor |
| Ocultar rutas en vez de protegerlas | `express.static` sirve todo el directorio; bloquear de verdad es lo único que funciona |
| Rotar el Client Secret de Spotify | Se puede volver a exponer. Mejor: no usarlo |

La seguridad real aquí viene de: **los secretos nunca salen del servidor**,
**superficie expuesta mínima** y **todo lo público es solo lectura**.
