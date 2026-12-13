/* ============================================================
   sdk.dll — Arranque local del servidor
   Uso:  node server.js
   ============================================================ */

const app = require('./api/index.js');
const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  const base = `http://localhost:${PORT}`;

  console.log('========================================');
  console.log(' sdk.dll — sitio + presencia');
  console.log('========================================');
  console.log(` URL:     ${base}`);
  console.log(` Health:  ${base}/health`);
  console.log(` Perfil:  ${base}/api/profile`);
  console.log(` Entorno: ${process.env.NODE_ENV === 'production' ? 'produccion' : 'desarrollo'}`);

  if (app.ownerTokenEphemeral) {
    console.log('');
    console.log(' ⚠️  OWNER_TOKEN no esta en el .env (es efimero).');
    console.log(`    OWNER_TOKEN=${app.ownerToken}`);
  }

  console.log('');
  console.log('========================================');
});
