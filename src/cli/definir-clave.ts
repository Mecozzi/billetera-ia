import { createInterface } from 'node:readline/promises';
import { text } from 'node:stream/consumers';
import { abrirDB } from '../core/db.js';
import { config } from '../core/config.js';
import { definirClave } from '../seguridad/auth.js';

// Define (o cambia) la contraseña del dashboard. Se pide por consola para que no quede en el historial del shell.
async function pedir(): Promise<[string, string]> {
  if (!process.stdin.isTTY) {
    const [a = '', b = ''] = (await text(process.stdin)).split(/\r?\n/);
    return [a, b];
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question('Nueva contraseña (mínimo 10 caracteres): ');
  const b = await rl.question('Repetila: ');
  rl.close();
  return [a, b];
}

const [clave, repetir] = await pedir();
if (clave !== repetir) {
  console.error('No coinciden.');
  process.exit(1);
}
await definirClave(abrirDB(config.dbPath, config.dbKey || undefined), clave);
console.log('Listo. Se cerraron las sesiones abiertas.');
