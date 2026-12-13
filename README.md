# sdk.dll - Sitio personal

Sitio personal con presencia en vivo de Discord. HTML, CSS y JavaScript
puros: sin framework, sin bundler. El unico paso de build copia los
estaticos a `public/`, versiona CSS/JS por hash y escribe la lista de
proyectos desde la API publica de GitHub.

**Produccion:** https://sdk-dll.pages.dev (Cloudflare Pages)
**Backup:** https://my-personal-site-jet.vercel.app (Vercel)

---

## Que hay aqui

| Pagina | Contenido |
|---|---|
| `index.html` | Estado de Discord en vivo, una frase y el indice del sitio |
| `bio.html` | Quien soy, en que trabajo, herramientas y enlaces |
| `proyectos.html` | Repositorios publicos, generados en el build |

Cuatro idiomas (ES / EN / PT / FR), una columna estrecha, sin imagenes:
todo el dibujo sale de CSS (scanlines, reglas de 1 px) y de tres kanji
que acompanan en el margen.

## Estructura

```
my-personal-site/
├── api/
│   └── index.js            # Backend Express: /api/profile y /api/kv
├── css/style.css           # Sistema visual completo
├── js/
│   ├── i18n.js             # Traducciones (es / en / pt / fr)
│   ├── lang.js             # Selector de idioma
│   ├── main.js             # Enlace activo, reloj y año del pie
│   ├── profile.js          # Presencia: estado + una linea de actividad
│   └── router.js           # Navegacion sin recarga
├── assets/                 # Favicon, manifest, iconos y OG image
├── scripts/repos.json      # Ultima copia buena de los repos (fallback)
├── functions/api/          # Cloudflare Pages Function
├── scripts/
│   ├── build.cjs           # -> public/ con versionado por hash
│   ├── assets.cjs          # Genera iconos y assets/og-image.png
│   └── audit.cjs           # Auditoria automatica del sitio
├── server.js               # Servidor local (puerto 3001)
├── robots.txt
├── sitemap.xml
└── llms.txt
```

## Comandos

```powershell
npm start                    # servidor local en :3001 (sirve public/ si existe)
node scripts/build.cjs       # genera public/
node scripts/audit.cjs       # auditoria automatica
node scripts/assets.cjs      # regenera iconos y la imagen OG
```

## Proyectos

`scripts/build.cjs` pide los repos publicos de `github.com/sdkdll` y los
escribe en `proyectos.html` entre los marcadores `<!-- REPOS:START -->` y
`<!-- REPOS:END -->`. La pagina no llama a GitHub desde el navegador.

Si la API no responde, el build usa `scripts/repos.json` (la ultima copia
buena, versionada en el repo). Si tampoco existe, deja el HTML como esta.
`GITHUB_TOKEN` es opcional; sin token alcanzan las 60 peticiones por hora.

## Seguridad

- CSP estricta (sin `unsafe-inline`), HSTS y `Permissions-Policy`
- Comparacion de tokens en tiempo constante
- Las claves privadas del KV (las que empiezan por `_`) no se devuelven
  a los visitantes: la comprobacion se hace en el servidor, en cada peticion
- Rate limiting en tres niveles
- Sin claves en el codigo: todo va en variables de entorno

## SEO y datos estructurados

- `canonical`, Open Graph y Twitter card en cada pagina, con titulo y
  descripcion unicos
- JSON-LD: `Person` + `WebSite` en la home, `ProfilePage` en la bio,
  `CollectionPage` en proyectos
- `robots.txt` que deja pasar explicitamente a los asistentes de IA
- `sitemap.xml` y `llms.txt`
- El contenido real esta en el HTML: el "view source" no esta vacio

## Dominio

El dominio canonico esta en `scripts/build.cjs`:

```js
const DEFAULT_DOMAIN = 'https://sdk-dll.pages.dev';
```

Cambialo (o exporta `SITE_URL`) y se actualizan a la vez el `canonical`,
las etiquetas OG, `robots.txt`, el `sitemap` y `llms.txt`.

## Despliegue

```powershell
npx wrangler pages deploy public --project-name sdk-dll --branch=main --commit-dirty=true
npx vercel deploy --prod --yes
```

Cloudflare Pages devuelve la pagina `404.html` con estado 404 real. En Vercel
la misma pagina se sirve con estado 200 (soft 404): su hosting responde
`index.html` a cualquier ruta desconocida, asi que el build agrega una
reescritura final a `/404.html` para que al menos el contenido sea correcto.

