/* ============================================================
   sdk.dll — Build (Cloudflare Pages / Vercel)
   1. Copia los estáticos a public/
   2. Versiona CSS/JS con hash del contenido (cache busting)
   3. Genera la lista de proyectos desde la API pública de GitHub
   4. Sustituye el dominio canónico por el configurado
   ============================================================ */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');

/* Dominio canonico. Cambiarlo aqui actualiza canonical, OG, robots,
   sitemap y llms.txt de una sola vez. */
const DEFAULT_DOMAIN = 'https://sdk-dll.pages.dev';
const SITE_URL = (process.env.SITE_URL || DEFAULT_DOMAIN).replace(/\/+$/, '');

const GITHUB_USER = process.env.GITHUB_USER || 'sdkdll';
const REPO_CACHE = path.join(ROOT, 'scripts', 'repos.json');

const HTML_FILES = ['index.html', 'bio.html', 'proyectos.html', '404.html'];
const STATIC_DIRS = ['css', 'js', 'assets'];
const CF_CONFIG = ['_headers', '_routes.json'];
const TEXT_FILES = ['robots.txt', 'sitemap.xml', 'llms.txt'];

/* ---------- Utilidades ---------- */

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

function hashFile(file) {
  if (!fs.existsSync(file)) return null;
  return crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex').slice(0, 8);
}

function versionizeHtml(html) {
  return html.replace(
    /(href|src)="((?:css|js|assets)\/[a-z0-9._-]+\.(?:css|js|png|svg|json))"/gi,
    (match, attr, ref) => {
      const hash = hashFile(path.join(ROOT, ref));
      return hash ? `${attr}="${ref}?v=${hash}"` : match;
    }
  );
}

function applySiteUrl(text) {
  return text.split(DEFAULT_DOMAIN).join(SITE_URL);
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ---------- GitHub ---------- */

/** GET a la API pública. Sin token funciona (60 req/h por IP). */
function getJSON(url) {
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': 'sdkdll-site-build',
      Accept: 'application/vnd.github+json'
    };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

    const req = https.get(url, { headers, timeout: 20000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('HTTP ' + res.statusCode));
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (err) {
          reject(err);
        }
      });
    });

    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

function repoRow(repo) {
  const meta = [
    repo.language || '—',
    repo.stargazers_count ? `★ ${repo.stargazers_count}` : null,
    (repo.pushed_at || repo.updated_at || '').slice(0, 7)
  ].filter(Boolean).join(' · ');

  const desc = (repo.description || '').trim();

  return [
    '        <li>',
    `          <a class="repo__name" href="${esc(repo.html_url)}" target="_blank" rel="noopener noreferrer">${esc(repo.name)}</a>`,
    `          <span class="repo__meta">${esc(meta)}</span>`,
    desc ? `          <p class="repo__desc">${esc(desc)}</p>` : '',
    '        </li>'
  ].filter(Boolean).join('\n');
}

function injectRepos(html, repos) {
  const rows = repos.length
    ? repos.map(repoRow).join('\n')
    : '        <li class="empty">Sin repositorios públicos todavía.</li>';

  const withRows = html.replace(
    /(<!-- REPOS:START -->)[\s\S]*?(<!-- REPOS:END -->)/,
    (match, start, end) => `${start}\n${rows}\n        ${end}`
  );

  return withRows.replace(
    /(<span class="count" id="repos-count">)[^<]*(<\/span>)/,
    `$1${repos.length}$2`
  );
}

async function loadRepos() {
  const url = `https://api.github.com/users/${GITHUB_USER}/repos?per_page=100&sort=pushed&type=owner`;

  let data;
  try {
    data = await getJSON(url);
  } catch (first) {
    // Un reintento: la API a veces corta la primera conexión.
    data = await getJSON(url);
    if (!data && first) throw first;
  }

  if (!Array.isArray(data)) throw new Error('respuesta inesperada');

  return data
    .filter((repo) => !repo.fork && !repo.private)
    .sort((a, b) => String(b.pushed_at).localeCompare(String(a.pushed_at)))
    .slice(0, 30);
}

function readRepoCache() {
  try {
    const data = JSON.parse(fs.readFileSync(REPO_CACHE, 'utf8'));
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

function writeRepoCache(repos) {
  const slim = repos.map((repo) => ({
    name: repo.name,
    html_url: repo.html_url,
    description: repo.description,
    language: repo.language,
    stargazers_count: repo.stargazers_count,
    pushed_at: repo.pushed_at,
    updated_at: repo.updated_at,
    fork: repo.fork,
    private: repo.private
  }));
  fs.mkdirSync(path.dirname(REPO_CACHE), { recursive: true });
  fs.writeFileSync(REPO_CACHE, JSON.stringify(slim, null, 2) + '\n', 'utf8');
}

/* ---------- Main ---------- */

async function main() {
  fs.rmSync(PUBLIC, { recursive: true, force: true });
  fs.mkdirSync(PUBLIC, { recursive: true });

  // 1. Estáticos
  for (const dir of STATIC_DIRS) {
    const src = path.join(ROOT, dir);
    if (fs.existsSync(src)) {
      copyDir(src, path.join(PUBLIC, dir));
      console.log(`  + ${dir}/`);
    }
  }

  // 2. Proyectos desde GitHub. Si falla la red se usa la última copia
  //    buena guardada en scripts/repos.json (nunca una lista vacía).
  let repos = null;
  try {
    repos = await loadRepos();
    writeRepoCache(repos);
    console.log(`  ~ ${repos.length} repositorios de github.com/${GITHUB_USER}`);
  } catch (err) {
    repos = readRepoCache();
    if (repos) {
      console.warn(`  ! GitHub no respondió (${err.message}); se usa la copia en scripts/repos.json`);
    } else {
      console.warn(`  ! GitHub no respondió (${err.message}) y no hay copia; se deja el HTML como está`);
    }
  }

  if (repos) {
    const file = path.join(ROOT, 'proyectos.html');
    const current = fs.readFileSync(file, 'utf8');
    const next = injectRepos(current, repos);
    if (next !== current) {
      fs.writeFileSync(file, next, 'utf8');
      console.log('  ~ proyectos.html (lista actualizada)');
    }
  }

  // 3. HTML con versionado
  for (const file of HTML_FILES) {
    const src = path.join(ROOT, file);
    if (!fs.existsSync(src)) {
      console.warn(`  ! ${file} no encontrado`);
      continue;
    }
    const html = applySiteUrl(versionizeHtml(fs.readFileSync(src, 'utf8')));
    fs.writeFileSync(path.join(PUBLIC, file), html, 'utf8');
    console.log(`  + ${file}`);
  }

  // 4. Archivos de texto para buscadores y agentes
  for (const file of TEXT_FILES) {
    const src = path.join(ROOT, file);
    if (!fs.existsSync(src)) continue;
    const text = fs.readFileSync(src, 'utf8').split('{{SITE_URL}}').join(SITE_URL);
    fs.writeFileSync(path.join(PUBLIC, file), text, 'utf8');
    console.log(`  + ${file}`);
  }

  // 5. Config de Cloudflare
  for (const file of CF_CONFIG) {
    const src = path.join(ROOT, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(PUBLIC, file));
      console.log(`  + ${file}`);
    }
  }

  console.log(`\n  public/ listo (${SITE_URL}).\n`);
}

main().catch((err) => {
  console.error('  Build falló:', err.message);
  process.exit(1);
});
