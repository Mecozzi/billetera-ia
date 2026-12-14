import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { auditar, guardarAjuste, leerAjuste, type DB } from '../core/db.js';

const scrypt = promisify(scryptCb) as (clave: string, sal: Buffer, largo: number, opciones: object) => Promise<Buffer>;
const PARAMS = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const DURACION_SESION_MS = 12 * 60 * 60 * 1000;

/** Hash de la contraseña con scrypt (resistente a fuerza bruta con GPU) y sal aleatoria. */
export async function definirClave(db: DB, clave: string) {
  if (clave.length < 10) throw new Error('La clave tiene que tener al menos 10 caracteres.');
  const sal = randomBytes(16);
  const hash = await scrypt(clave.normalize('NFKC'), sal, 32, PARAMS);
  guardarAjuste(db, 'clave_hash', `scrypt$${sal.toString('base64')}$${hash.toString('base64')}`);
  // Cambiar la clave cierra todas las sesiones abiertas.
  db.prepare('DELETE FROM sesiones_web').run();
  auditar(db, 'clave_definida');
}

export const hayClave = (db: DB) => !!leerAjuste(db, 'clave_hash');

export async function verificarClave(db: DB, clave: string): Promise<boolean> {
  const guardado = leerAjuste(db, 'clave_hash');
  if (!guardado) return false;
  const [, sal, hash] = guardado.split('$');
  const esperado = Buffer.from(hash, 'base64');
  const calculado = await scrypt(clave.normalize('NFKC'), Buffer.from(sal, 'base64'), esperado.length, PARAMS);
  return timingSafeEqual(esperado, calculado); // comparación en tiempo constante
}

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

/** Token aleatorio de 256 bits. En la base se guarda solo su hash: un dump de la base no permite robar sesiones. */
export function crearSesion(db: DB, ahora = Date.now()): string {
  const token = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sesiones_web WHERE expira_en < ?').run(ahora);
  db.prepare('INSERT INTO sesiones_web (token_hash, creada_en, expira_en) VALUES (?, ?, ?)').run(hashToken(token), ahora, ahora + DURACION_SESION_MS);
  return token;
}

export function sesionValida(db: DB, token: string | undefined, ahora = Date.now()): boolean {
  if (!token) return false;
  const s = db.prepare('SELECT expira_en FROM sesiones_web WHERE token_hash = ?').get(hashToken(token)) as { expira_en: number } | undefined;
  return !!s && s.expira_en > ahora;
}

export function cerrarSesion(db: DB, token: string | undefined) {
  if (token) db.prepare('DELETE FROM sesiones_web WHERE token_hash = ?').run(hashToken(token));
}

export const duracionSesionSegundos = DURACION_SESION_MS / 1000;
