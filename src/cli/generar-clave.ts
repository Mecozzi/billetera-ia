import { randomBytes } from 'node:crypto';
// Genera una clave aleatoria de 256 bits para DB_ENCRYPTION_KEY.
console.log(`DB_ENCRYPTION_KEY=${randomBytes(32).toString('base64url')}`);
