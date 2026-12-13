/* ============================================================
   Generador de secretos seguros
   Uso: node generar-secret.js [nombre-de-la-variable]
   Ejemplos:
     node generar-secret.js SESSION_SECRET
     node generar-secret.js DISCORD_CLIENT_SECRET
   ============================================================ */

const crypto = require('crypto');

const nombre = process.argv[2] || 'SESSION_SECRET';
const valor = crypto.randomBytes(48).toString('base64url');

console.log('');
console.log('  Variable:  ' + nombre);
console.log('  Valor:     ' + valor);
console.log('');
console.log('  Añádelo a tu archivo .env:');
console.log('  ' + nombre + '=' + valor);
console.log('');
console.log('  ⚠️  No lo subas a GitHub. El .env ya está en .gitignore.');
console.log('');
