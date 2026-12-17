/**
 * Pruebas de integración: levantan la API real sobre HTTP (no `api.request` en memoria), con una base
 * SQLCipher en disco, contraseña, cookie de sesión y CSRF, y recorren el uso diario de punta a punta.
 * Todos los datos son inventados.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serve, type ServerType } from '@hono/node-server';
import { Hono } from 'hono';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3-multiple-ciphers';
import { abrirDB } from '../src/core/db.js';
import { crearApp } from '../src/app.js';
import { crearAPI } from '../src/interfaces/api.js';
import { definirClave } from '../src/seguridad/auth.js';
import { MercadoFijo } from '../src/externos/mercado.js';

const HOY = '2026-12-12';
const CLAVE_DB = 'clave-de-prueba-integracion-0123456789';
const CONTRASENA = 'una contraseña de prueba larga';

let dir: string;
let rutaDB: string;
let servidor: ServerType;
let base: string;
let cookie = '';

/** Cliente HTTP mínimo que guarda la cookie de sesión y manda el Origin propio (como el navegador). */
async function pedir(ruta: string, init: RequestInit & { json?: unknown } = {}) {
  const headers = new Headers(init.headers);
  headers.set('origin', base);
  if (cookie) headers.set('cookie', cookie);
  if (init.json !== undefined) headers.set('content-type', 'application/json');
  const r = await fetch(`${base}/api${ruta}`, { ...init, headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body });
  const setCookie = r.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  return r;
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'billetera-integracion-'));
  rutaDB = join(dir, 'billetera.db');
  const db = abrirDB(rutaDB, CLAVE_DB);
  await definirClave(db, CONTRASENA);
  const app = crearApp({ db, ia: null, mercado: new MercadoFijo(), hoy: () => HOY });
  const http = new Hono();
  http.route('/api', crearAPI(app));
  await new Promise<void>((listo) => {
    servidor = serve({ fetch: http.fetch, port: 0, hostname: '127.0.0.1' }, (info) => {
      base = `http://127.0.0.1:${info.port}`;
      listo();
    });
  });
});

afterAll(() => {
  servidor?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('integración: uso diario sobre HTTP', () => {
  it('sin sesión no se puede leer nada', async () => {
    expect((await pedir('/resumen')).status).toBe(401);
    expect(await (await pedir('/sesion')).json()).toEqual({ requiereClave: true, autenticado: false });
  });

  it('rechaza la contraseña incorrecta y entra con la correcta (cookie HttpOnly, SameSite=Strict)', async () => {
    expect((await pedir('/login', { method: 'POST', json: { clave: 'otra' } })).status).toBe(401);
    const r = await pedir('/login', { method: 'POST', json: { clave: CONTRASENA } });
    expect(r.status).toBe(200);
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    expect(r.headers.get('set-cookie')).toMatch(/SameSite=Strict/i);
    expect(await (await pedir('/sesion')).json()).toMatchObject({ autenticado: true });
  });

  it('importa un resumen en CSV y no lo duplica si se sube dos veces', async () => {
    const subir = () => {
      const fd = new FormData();
      const csv = 'Fecha;Detalle;Importe\n03/12/2026;SUPERMERCADO EL SOL;-42.500,00\n05/12/2026;FARMACIA CENTRAL;-12.300,00\n';
      fd.append('archivo', new File([csv], 'banco.csv'));
      return pedir('/importar', { method: 'POST', body: fd });
    };
    expect(await (await subir()).json()).toMatchObject({ insertados: 2, duplicados: 0 });
    expect(await (await subir()).json()).toMatchObject({ insertados: 0, duplicados: 2 });
  });

  it('un formulario enviado desde otro sitio se rechaza (CSRF)', async () => {
    const fd = new FormData();
    fd.append('archivo', new File(['Fecha;Detalle;Importe\n'], 'x.csv'));
    const r = await fetch(`${base}/api/importar`, { method: 'POST', body: fd, headers: { origin: 'https://sitio-malo.example', cookie } });
    expect(r.status).toBe(403);
  });

  let idCafe = 0;
  it('anota gastos a mano: dos iguales el mismo día cuentan como dos', async () => {
    const cafe = { fecha: '2026-12-10', descripcion: 'Café', monto: 2500, tipo: 'gasto', categoria: 'Delivery y restaurantes' };
    const a = await pedir('/movimientos', { method: 'POST', json: cafe });
    const b = await pedir('/movimientos', { method: 'POST', json: cafe });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    idCafe = (await a.json()).id;
    const movs = await (await pedir('/movimientos?desde=2026-12-10&hasta=2026-12-10')).json();
    expect(movs.filter((m: { descripcion: string }) => m.descripcion === 'Café')).toHaveLength(2);
    expect(movs[0]).toMatchObject({ categoria: 'Delivery y restaurantes', categorizadoPor: 'usuario' });
  });

  it('valida lo que se anota', async () => {
    const malos = [
      { fecha: '10/12/2026', descripcion: 'x', monto: 1, tipo: 'gasto', categoria: 'Otros' },
      { fecha: '2026-12-10', descripcion: '', monto: 1, tipo: 'gasto', categoria: 'Otros' },
      { fecha: '2026-12-10', descripcion: 'x', monto: -5, tipo: 'gasto', categoria: 'Otros' },
      { fecha: '2026-12-10', descripcion: 'x', monto: 1, tipo: 'gasto', categoria: 'Inventada' },
    ];
    for (const m of malos) expect((await pedir('/movimientos', { method: 'POST', json: m })).status).toBe(400);
  });

  it('corrige un gasto y puede aplicar la categoría a todo el comercio (y a los que vengan)', async () => {
    const movs = await (await pedir('/movimientos?texto=FARMACIA')).json();
    const r = await pedir(`/movimientos/${movs[0].id}`, { method: 'PATCH', json: { categoria: 'Salud y bienestar', aplicarAlComercio: true } });
    expect(r.status).toBe(200);
    expect((await r.json()).movimiento).toMatchObject({ categoria: 'Salud y bienestar', categorizadoPor: 'usuario' });

    // Un resumen nuevo del mismo comercio ya entra con la categoría que eligió el usuario.
    const fd = new FormData();
    fd.append('archivo', new File(['Fecha;Detalle;Importe\n11/12/2026;FARMACIA CENTRAL;-8.000,00\n'], 'banco2.csv'));
    await pedir('/importar', { method: 'POST', body: fd });
    const despues = await (await pedir('/movimientos?texto=FARMACIA')).json();
    expect(despues).toHaveLength(2);
    expect(despues.every((m: { categoria: string }) => m.categoria === 'Salud y bienestar')).toBe(true);
  });

  it('edita monto y fecha, y borra un gasto', async () => {
    const r = await pedir(`/movimientos/${idCafe}`, { method: 'PATCH', json: { monto: 3000, fecha: '2026-12-11' } });
    expect((await r.json()).movimiento).toMatchObject({ monto: 3000, fecha: '2026-12-11' });
    expect((await pedir(`/movimientos/${idCafe}`, { method: 'DELETE' })).status).toBe(200);
    expect((await pedir(`/movimientos/${idCafe}`, { method: 'DELETE' })).status).toBe(404);
    expect((await pedir('/movimientos/999999', { method: 'PATCH', json: { monto: 1 } })).status).toBe(404);
  });

  it('el resumen del mes refleja lo cargado y lo corregido', async () => {
    const r = await (await pedir('/resumen?mes=2026-12')).json();
    const salud = r.porCategoria.find((c: { categoria: string }) => c.categoria === 'Salud y bienestar');
    expect(salud.total).toBe(20300);
    expect(r.gastosARS).toBe(42500 + 12300 + 8000 + 2500);
  });

  it('cada cambio queda en la auditoría', async () => {
    const eventos = (await (await pedir('/auditoria')).json()).map((e: { evento: string }) => e.evento);
    for (const e of ['login', 'login_fallido', 'movimiento_manual', 'movimiento_editado', 'movimiento_borrado']) expect(eventos).toContain(e);
  });

  it('la base en disco está cifrada: sin la clave no se puede leer', () => {
    expect(readFileSync(rutaDB).subarray(0, 15).toString()).not.toBe('SQLite format 3');
    const sinClave = new Database(rutaDB);
    expect(() => sinClave.prepare('SELECT count(*) FROM movimientos').get()).toThrow();
    sinClave.close();
  });

  it('al cerrar sesión se pierde el acceso', async () => {
    await pedir('/logout', { method: 'POST' });
    cookie = cookie.replace(/=.*/, '=invalida');
    expect((await pedir('/resumen')).status).toBe(401);
  });
});
