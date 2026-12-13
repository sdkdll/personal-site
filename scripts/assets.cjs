/* Genera los iconos y la imagen de Open Graph.
   Uso: node scripts/assets.cjs

   Necesita playwright-core (ya instalado en la raíz del workspace). */

const path = require('path');
const fs = require('fs');

function loadPlaywright() {
  const candidates = [
    'playwright-core',
    'playwright',
    path.join(__dirname, '..', 'node_modules', 'playwright-core'),
    path.join(__dirname, '..', '..', 'node_modules', 'playwright-core')
  ];
  for (const c of candidates) {
    try { return require(c); } catch { /* siguiente */ }
  }
  console.error('  ! Necesitas playwright-core: npm i -D playwright-core');
  process.exit(1);
}

const { chromium } = loadPlaywright();

const ROOT = path.join(__dirname, '..');
const ASSETS = path.join(ROOT, 'assets');

/* ---------- Monograma ---------- */
const svg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}">
  <rect width="32" height="32" fill="#0a0a0b"/>
  <rect x="0.5" y="0.5" width="31" height="31" fill="none" stroke="#3a3a33" stroke-width="1"/>
  <text x="16" y="23.5" text-anchor="middle" font-family="ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace" font-size="21" font-weight="700" letter-spacing="-0.5" fill="#f0b010">s</text>
  <rect x="11" y="26" width="10" height="1" fill="#3a3a33"/>
</svg>`;

/* ---------- Tarjeta social ---------- */
const OG = `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: 1200px; height: 630px; overflow: hidden; position: relative;
    background: #0a0a0b; color: #e9e6de;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .scan {
    position: absolute; inset: 0;
    background: repeating-linear-gradient(to bottom, rgba(233,230,222,.03) 0 1px, transparent 1px 4px);
  }
  .frame { position: absolute; inset: 34px; border: 1px solid #24241f; }
  .wrap { position: absolute; inset: 34px; padding: 62px 68px; display: flex; flex-direction: column; justify-content: space-between; }
  .kicker {
    font-family: ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace;
    font-size: 17px; letter-spacing: .06em; color: #6b6861;
  }
  .kicker b { color: #f0b010; font-weight: 400; }
  h1 { font-size: 128px; line-height: .86; font-weight: 700; letter-spacing: -7px; margin: 10px 0 0 -6px; }
  .rule { width: 84px; height: 1px; background: #f0b010; margin: 34px 0 26px; }
  .sub { font-size: 29px; line-height: 1.4; color: #a5a199; letter-spacing: -0.4px; max-width: 720px; }
  .sub b { color: #e9e6de; font-weight: 500; }
  .bottom {
    display: flex; justify-content: space-between; align-items: baseline;
    font-family: ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace;
    font-size: 16px; letter-spacing: .05em; color: #6b6861;
  }
  .kanji {
    position: absolute; top: 62px; right: 62px;
    display: flex; flex-direction: column; gap: 26px; align-items: center;
    font-size: 22px; line-height: 1; color: #3a3a33; letter-spacing: .2em;
    writing-mode: vertical-rl;
  }
</style></head>
<body>
  <div class="scan"></div>
  <div class="frame"></div>
  <div class="wrap">
    <div>
      <div class="kicker">sdk.dll <b>·</b> sitio personal · venezuela</div>
      <h1>sdk.dll</h1>
      <div class="rule"></div>
      <p class="sub">Ingeniería inversa, <b>hardware viejo</b> y archivado.</p>
    </div>
    <div class="bottom">
      <span>github.com/sdkdll</span>
      <span>sdk-dll.pages.dev</span>
    </div>
  </div>
  <div class="kanji"><span>雨</span><span>記録</span><span>機械</span></div>
</body></html>`;

(async () => {
  fs.mkdirSync(ASSETS, { recursive: true });

  const browser = await chromium.launch();

  /* Iconos */
  for (const [name, size] of [['favicon-32x32.png', 32], ['apple-touch-icon.png', 180], ['icon-512.png', 512]]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<html><body style="margin:0;background:#0a0a0b">${svg(size)}</body></html>`,
      { waitUntil: 'load' }
    );
    await page.screenshot({ path: path.join(ASSETS, name) });
    await page.close();
    console.log(`  assets/${name}  ${size}x${size}`);
  }

  /* Tarjeta social */
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(OG, { waitUntil: 'load' });
  await page.screenshot({ path: path.join(ASSETS, 'og-image.png') });
  await page.close();
  console.log('  assets/og-image.png  1200x630');

  await browser.close();
})();
