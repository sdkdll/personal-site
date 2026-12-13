/* ============================================================
   sdk.dll — Auditoría del sitio
   Comprueba de forma automática las señales de "sitio vibecodeado"
   y los requisitos básicos de calidad (SEO, a11y, seguridad).

   Uso:  node scripts/audit.cjs
   ============================================================ */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const SRC = ROOT;

const PAGES = ['index.html', 'bio.html', 'proyectos.html', '404.html'];
const MAIN_PAGES = ['index.html', 'bio.html', 'proyectos.html'];

const results = [];
const add = (ok, label, detail) => results.push({ ok, label, detail: detail || '' });

function read(file, base = PUBLIC) {
  const p = path.join(base, file);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}

const plain = (html) => html
  .replace(/<script[\s\S]*?<\/script>/g, ' ')
  .replace(/<style[\s\S]*?<\/style>/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/* ---------- 1. Contenido real en el HTML ---------- */
const html = {};
for (const p of PAGES) html[p] = read(p) || '';

const MIN_TEXT = { 'index.html': 250, 'bio.html': 700, 'proyectos.html': 350 };
for (const p of Object.keys(MIN_TEXT)) {
  const text = plain(html[p]);
  add(text.length > MIN_TEXT[p], `View source con contenido real (${p})`, `${text.length} caracteres de texto`);
}

const bioParas = (html['bio.html'].match(/<p data-i18n="bio\.p\d">([^<]{20,})/g) || []).length;
add(bioParas >= 5, 'Bio con los párrafos en el HTML', `${bioParas}/5`);

const repoRows = (html['proyectos.html'].match(/class="repo__name"/g) || []).length;
add(repoRows >= 1, 'Lista de proyectos generada en el HTML', `${repoRows} repositorios`);

const marcadores = ['<!-- REPOS:START -->', '<!-- REPOS:END -->'].every((m) => html['proyectos.html'].includes(m));
add(marcadores, 'Proyectos conserva los marcadores de inyección');

/* ---------- 2. Títulos y descripciones únicos ---------- */
const titles = PAGES.map((p) => (html[p].match(/<title>([^<]*)<\/title>/) || [])[1]);
add(new Set(titles).size === titles.length, 'Títulos únicos por página', titles.map((t) => (t || '').slice(0, 22)).join(' | '));

const descs = MAIN_PAGES.map((p) => (html[p].match(/<meta name="description" content="([^"]*)"/) || [])[1]);
add(descs.every((d) => d && d.length > 50 && d.length < 175), 'Meta description única y con largo útil',
  descs.map((d) => (d || '').length).join(' / ') + ' caracteres');

/* ---------- 3. Canonical, OG, JSON-LD ---------- */
for (const p of MAIN_PAGES) {
  const h = html[p];
  add(/<link rel="canonical" href="https?:\/\/[^"]+"/.test(h), `Canonical en ${p}`);
  add(/property="og:title"/.test(h) && /property="og:image"/.test(h) && /property="og:url"/.test(h), `Open Graph completo en ${p}`);
  add(/name="twitter:card"/.test(h), `Twitter card en ${p}`);
  const m = h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  let ok = false;
  let detail = 'sin JSON-LD';
  if (m) {
    try {
      const j = JSON.parse(m[1]);
      ok = true;
      detail = j['@type'] || (j['@graph'] || []).map((x) => x['@type']).join(' + ');
    } catch (e) {
      detail = 'JSON inválido: ' + e.message;
    }
  }
  add(ok, `Datos estructurados en ${p}`, detail);
}

/* ---------- 4. Encabezados y accesibilidad ---------- */
for (const p of PAGES) {
  const h = html[p];
  const h1s = (h.match(/<h1[\s>]/g) || []).length;
  add(h1s === 1, `Un solo <h1> en ${p}`, `${h1s}`);
  add(/<html lang="[a-z]{2}"/.test(h), `Atributo lang en ${p}`);
  add(/<meta charset="utf-8">/i.test(h), `Charset declarado en ${p}`);
  add(/rel="icon"/.test(h) && /rel="manifest"/.test(h) && /apple-touch-icon/.test(h), `Favicon + manifest + apple-touch en ${p}`);
  add(/<main[\s>]/i.test(h) && /id="main"/.test(h), `Landmark <main> en ${p}`);
  add(/class="skip-link"/.test(h), `Enlace de salto en ${p}`);
  const imgs = h.match(/<img[^>]*>/g) || [];
  const sinAlt = imgs.filter((i) => !/\salt=/.test(i)).length;
  add(sinAlt === 0, `Todas las <img> con alt en ${p}`, `${imgs.length} imágenes`);
}

for (const p of MAIN_PAGES) {
  add(/aria-current="page"/.test(html[p]), `Enlace activo marcado en ${p}`);
  add(/class="rail" aria-hidden="true"/.test(html[p]), `Rail de kanji en ${p}`);
}

/* ---------- 5. Archivos para buscadores y agentes ---------- */
for (const f of ['robots.txt', 'sitemap.xml', 'llms.txt']) {
  const c = read(f);
  add(!!c && c.length > 40, `Existe ${f}`, c ? `${c.length} bytes` : 'falta');
}
const robots = read('robots.txt') || '';
const blanket = /^\s*Disallow:\s*\/\s*$/m.test(robots);
add(!blanket, 'robots.txt no bloquea a los rastreadores', blanket ? 'Disallow: / global' : 'sin bloqueo global');
add(/GPTBot/.test(robots) && /ClaudeBot/.test(robots) && /PerplexityBot/.test(robots), 'robots.txt permite explícitamente a los asistentes de IA');
add(/Sitemap:\s*https?:\/\//.test(robots), 'robots.txt apunta al sitemap');
const sitemap = read('sitemap.xml') || '';
add((sitemap.match(/<loc>/g) || []).length >= 3, 'sitemap.xml con las 3 páginas', `${(sitemap.match(/<loc>/g) || []).length} URLs`);
add(!/{{SITE_URL}}/.test(sitemap + robots), 'Sin tokens sin resolver en robots/sitemap');
add(!/music\.html|js\/(?:player|songs|canciones|music)\.js/i.test(sitemap + robots + (read('llms.txt') || '')), 'Sin restos de la sección de música');

/* ---------- 6. Disciplina visual ----------
   Se permiten solo los degradados monocromos (texturas, viñetas). Lo
   que no se permite es un degradado entre dos colores distintos. */
function isAchromatic(color) {
  const hex = color.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (h.length < 6) return true;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return Math.abs(r - g) < 12 && Math.abs(g - b) < 12 && Math.abs(r - b) < 12;
  }
  const rgb = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) {
    const r = +rgb[1], g = +rgb[2], b = +rgb[3];
    return Math.abs(r - g) < 12 && Math.abs(g - b) < 12 && Math.abs(r - b) < 12;
  }
  return true; // transparent, currentColor, etc.
}

function strongGradients(text) {
  const out = [];
  const re = /(?:linear|radial|conic)-gradient\(([^;]*?)\)/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const stops = m[1].match(/#[0-9a-f]{3,8}|rgba?\([^)]*\)/gi) || [];
    const chromatic = stops.filter((c) => !isAchromatic(c));
    if (chromatic.length > 1) out.push(m[0].slice(0, 60));
  }
  return out;
}

const css = read('css/style.css') || '';
const badGradients = strongGradients(css);
add(badGradients.length === 0, 'Sin degradados de dos colores fuertes',
  badGradients.length ? badGradients.join(' | ') : 'solo textura monocroma');

add(!/border-radius\s*:\s*(?!0)/.test(css), 'Cero esquinas redondeadas');
add(!/backdrop-filter/.test(css), 'Cero desenfoques de fondo');
add(!/box-shadow/.test(css), 'Cero sombras de caja');
add(!/glow|text-shadow/i.test(css), 'Cero halos ni sombras de texto');

const purple = (css.match(/#a855f7|#7e22ce|#c084fc|#818cf8|168,\s*85,\s*247/gi) || []).length;
add(purple === 0, 'Sin púrpuras en el CSS', `${purple} encontrados`);

const jsDir = path.join(PUBLIC, 'js');
const jsFiles = fs.existsSync(jsDir) ? fs.readdirSync(jsDir) : [];
let jsPurple = 0;
for (const f of jsFiles) jsPurple += ((read(path.join('js', f)) || '').match(/168,\s*85,\s*247|#a855f7/g) || []).length;
add(jsPurple === 0, 'Sin púrpuras en el JS', `${jsPurple} encontrados`);

const allSource = MAIN_PAGES.map((p) => html[p]).join('\n') + css + jsFiles.map((f) => read(path.join('js', f)) || '').join('\n');
const emoji = (allSource.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) || [])
  .filter((ch) => ch !== '\u2605' && ch !== '\u2606').length;
add(emoji === 0, 'Cero emoji como iconos', `${emoji} encontrados`);

add(!/canvas-bg|requestAnimationFrame\(frame\)/.test(html['index.html'] + (read('js/main.js', SRC) || '')), 'Sin fondo animado en canvas');
add(!/font-family[^;]*fonts\.googleapis|@import\s+url\(/.test(css), 'Sin fuentes externas ni @import');

/* ---------- 7. Sin restos de la versión anterior ---------- */
const leftovers = ['music.html', 'js/player.js', 'js/songs.js', 'js/canciones.js', 'js/music.js'];
const found = leftovers.filter((f) => fs.existsSync(path.join(PUBLIC, f)));
add(found.length === 0, 'Sin restos de música ni reproductor', found.join(', ') || '0 archivos');
add(MAIN_PAGES.every((p) => !/(?:href|src)=["'][^"']*music/i.test(html[p])), 'Ninguna página enlaza a la antigua sección de música');

/* ---------- 8. Cuatro idiomas completos ---------- */
const i18n = read('js/i18n.js') || '';
const langs = ['es', 'en', 'pt', 'fr'].filter((l) => new RegExp(`^\\s{2}${l}:\\s*\\{`, 'm').test(i18n));
add(langs.length === 4, 'Cuatro idiomas definidos', langs.join(' '));
const keysPerLang = ['es', 'en', 'pt', 'fr'].map((l) => {
  const block = i18n.split(new RegExp(`^\\s{2}${l}:\\s*\\{`, 'm'))[1] || '';
  const body = block.split(/^\s{2}\},?$/m)[0] || '';
  return (body.match(/^\s{4}'[a-z0-9.]+':/gim) || []).length;
});
add(new Set(keysPerLang).size === 1 && keysPerLang[0] > 40, 'Los cuatro idiomas tienen las mismas claves',
  keysPerLang.join(' / ') + ' claves');

/* ---------- 9. Sin secretos en el código ---------- */
const SECRET_PATTERNS = [
  /[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/,  // JWT
  /sk-[A-Za-z0-9]{20,}/,
  /gh[pousr]_[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /client_secret\s*[:=]\s*["'][^"']{12,}["']/i,
  /api[_-]?key\s*[:=]\s*["'][^"']{12,}["']/i,
  /Bearer\s+[A-Za-z0-9._-]{30,}/
];
let leaks = 0;
const scan = [];
for (const dir of ['js', 'css', 'assets']) {
  const full = path.join(PUBLIC, dir);
  if (!fs.existsSync(full)) continue;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!/\.(js|css|html|json)$/.test(e.name)) continue;
      const c = fs.readFileSync(p, 'utf8');
      SECRET_PATTERNS.forEach((re) => { if (re.test(c)) { leaks++; scan.push(p.replace(PUBLIC, 'public')); } });
    }
  };
  walk(full);
}
for (const p of PAGES) {
  const c = read(p) || '';
  SECRET_PATTERNS.forEach((re) => { if (re.test(c)) { leaks++; scan.push(p); } });
}
add(leaks === 0, 'Sin claves ni tokens en el código que llega al navegador', leaks ? scan.join(', ') : '0 hallazgos');

/* ---------- 10. Source maps ---------- */
let maps = 0;
const walkMaps = (d) => {
  if (!fs.existsSync(d)) return;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walkMaps(p);
    else if (e.name.endsWith('.map')) maps++;
  }
};
walkMaps(PUBLIC);
add(maps === 0, 'Sin source maps en el despliegue', `${maps}`);

/* ---------- 11. 404 ---------- */
const e404 = html['404.html'];
add(!!e404 && /<h1/i.test(e404), 'Página 404 con su propio <h1>');
add(/name="robots" content="noindex/.test(e404 || ''), 'La 404 está en noindex');
add(!/<link rel="canonical"/.test(e404 || ''), 'La 404 no declara canonical');

/* ---------- 12. Tamaño del paquete ---------- */
let bytes = 0;
const walkSize = (d) => {
  if (!fs.existsSync(d)) return;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walkSize(p);
    else bytes += fs.statSync(p).size;
  }
};
walkSize(PUBLIC);
add(bytes < 700 * 1024, 'Sin bundle gigante', `${Math.round(bytes / 1024)} KB totales`);

/* ---------- 13. Cabeceras de seguridad ---------- */
const headers = read('_headers') || '';
add(/Content-Security-Policy/.test(headers), 'CSP definida');
add(/Strict-Transport-Security/.test(headers), 'HSTS activa');
add(/Permissions-Policy/.test(headers), 'Permissions-Policy definida');
add(!/youtube/.test(headers), 'La CSP ya no permite iframes de YouTube');

/* ---------- 14. Rate limiting en el servidor ---------- */
const apiSrc = read('api/index.js', SRC) || '';
add(/rateLimit\(/.test(apiSrc), 'Rate limiting en el servidor');
add((apiSrc.match(/rateLimit\(/g) || []).length >= 3, 'Varios niveles de rate limit', `${(apiSrc.match(/rateLimit\(/g) || []).length} limitadores`);
add(/isOwner\(req\)/.test(apiSrc) && /timingSafeEqual/.test(apiSrc), 'Comprobación de propietario en el servidor, con comparación en tiempo constante');
add(/startsWith\('_'\)/.test(apiSrc), 'Las claves privadas del KV no se devuelven a los visitantes');

/* ---------- 15. Imágenes con dimensiones ---------- */
let sinDim = 0;
for (const p of PAGES) {
  const imgs = (html[p].match(/<img[^>]*>/g) || []);
  sinDim += imgs.filter((i) => !/width=/.test(i) || !/height=/.test(i)).length;
}
add(sinDim === 0, 'Todas las imágenes con width y height (evita CLS)', `${sinDim} sin dimensiones`);

/* ---------- Resultado ---------- */
const ok = results.filter((r) => r.ok).length;
const bad = results.length - ok;

console.log('\n  AUDITORÍA DEL SITIO\n');
for (const r of results) {
  console.log(`  ${r.ok ? 'OK  ' : 'FALLA'}  ${r.label}${r.detail ? '  — ' + r.detail : ''}`);
}
console.log(`\n  ${ok}/${results.length} comprobaciones correctas${bad ? `, ${bad} pendientes` : ''}\n`);

process.exit(bad ? 1 : 0);
