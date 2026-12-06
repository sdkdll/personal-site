# sdk.dll

Personal site of Santiago (`sdk.dll`) with a live Discord presence card (Lanyard).
Static front end, one Express endpoint, deploys to Vercel or Cloudflare Pages.

Plain HTML, CSS and JavaScript. No framework, no bundler, no tracking.

## What’s here

- **Home (`index.html`)**: intro + live Discord presence via Lanyard.
- **Bio (`bio.html`)**: about, skills, and links.
- **API (`/api/profile`)**: small server endpoint that reads Lanyard and returns the profile/status used by the site.

## Local dev

```bash
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:3001

## Environment

Set your Discord user ID (the one used by Lanyard):

```env
LANYARD_USER_ID=YOUR_DISCORD_USER_ID
```

For Lanyard to report your presence, join the Lanyard Discord and enable the relevant Discord presence settings.

## Build / deploy

```bash
npm run build
```

This generates `public/` (static files). The included GitHub Action deploys to Vercel/Cloudflare Pages (see `.github/workflows/deploy.yml` and configure secrets).

## Project structure

- `index.html`, `bio.html`, `404.html` – pages
- `css/style.css` – styles
- `js/main.js` – background/reveal
- `js/profile.js` – Lanyard presence rendering
- `js/i18n.js`, `js/lang.js` – translations
- `js/router.js` – soft navigation
- `server/app.js` – Express app / API
- `api/index.js` – serverless entry
- `scripts/build.js` – build to `public/`

