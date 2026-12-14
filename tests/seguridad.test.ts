import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { abrirDB, insertarMovimientos, listarMovimientos } from '../src/core/db.js';
import { redactar } from '../src/seguridad/redactar.js';
import { definirClave, crearSesion, sesionValida } from '../src/seguridad/auth.js';
import { Limitador } from '../src/seguridad/limites.js';
import { validarArchivo } from '../src/importadores/index.js';
import { crearAPI } from '../src/interfaces/api.js';
import { Agente } from '../src/agente/agente.js';
import { appConDatos, clienteFalso, texto, usoHerramienta } from './helpers.js';

const JSON_H = { 'content-type': 'application/json' };

describe('cifrado de la base', () => {
  const ruta = join(tmpdir(), `billetera-test-${process.pid}.db`);
  it('el archivo no contiene texto legible y no abre sin la clave correcta', () => {
    rmSync(ruta, { force: true });
    const db = abrirDB(ruta, 'clave-de-prueba-123');
    insertarMovimientos(db, [{ fecha: '2026-11-01', descripcion: 'NETFLIX.COM', monto: 14999, moneda: 'ARS', tipo: 'gasto', origen: 't' }]);
    db.close();
    expect(readFileSync(ruta).includes('NETFLIX')).toBe(false);
    expect(() => abrirDB(ruta, 'otra-clave')).toThrow(/clave de cifrado/);
    expect(listarMovimientos(abrirDB(ruta, 'clave-de-prueba-123'))).toHaveLength(1);
    rmSync(ruta, { force: true });
  });
});

describe('minimización de datos', () => {
  it.each([
    ['TRANSF A CBU 0170099220000067797370 JUAN', 'TRANSF A CBU [CBU …7370] JUAN'],
    ['PAGO TARJ 4509 9535 6623 3704', 'PAGO TARJ [tarjeta …3704]'],
    ['TRANSFERENCIA CUIT 20-12345678-9', 'TRANSFERENCIA CUIT [CUIT]'],
    ['ENVIO A mi.alias.banco', 'ENVIO A [alias]'],
    ['NETFLIX.COM', 'NETFLIX.COM'],
    ['contacto juan@mail.com', 'contacto [email]'],
  ])('%s', (entrada, esperado) => expect(redactar(entrada)).toBe(esperado));

  it('lo que se guarda ya está enmascarado (y por lo tanto nunca llega a la IA)', () => {
    const db = abrirDB(':memory:');
    insertarMovimientos(db, [{ fecha: '2026-11-01', descripcion: 'TRANSF 0170099220000067797370', monto: 1, moneda: 'ARS', tipo: 'gasto', origen: 't' }]);
    expect(listarMovimientos(db)[0].descripcion).not.toMatch(/0170099220000067797370/);
  });

  it('acota el largo de las descripciones', () => expect(redactar('x'.repeat(500))).toHaveLength(120));
});

describe('contraseña y sesiones', () => {
  it('rechaza claves cortas y no guarda la clave en texto plano', async () => {
    const db = abrirDB(':memory:');
    await expect(definirClave(db, 'corta')).rejects.toThrow();
    await definirClave(db, 'una-clave-larga-y-segura');
    const guardado = JSON.stringify(db.prepare('SELECT * FROM ajustes').all());
    expect(guardado).not.toContain('una-clave-larga');
    expect(guardado).toContain('scrypt$');
  });

  it('las sesiones vencen y en la base se guarda solo el hash del token', () => {
    const db = abrirDB(':memory:');
    const token = crearSesion(db, 0);
    expect(sesionValida(db, token, 1000)).toBe(true);
    expect(sesionValida(db, token, 13 * 3600 * 1000)).toBe(false);
    expect(JSON.stringify(db.prepare('SELECT * FROM sesiones_web').all())).not.toContain(token);
  });

  it('limita los intentos', () => {
    let t = 0;
    const l = new Limitador(2, 1000, () => t);
    expect([l.consumir('ip'), l.consumir('ip'), l.consumir('ip')]).toEqual([0, 0, 1]);
    t = 1001;
    expect(l.consumir('ip')).toBe(0);
  });
});

describe('API protegida', () => {
  async function apiConClave() {
    const app = await appConDatos();
    await definirClave(app.db, 'una-clave-larga-y-segura');
    return { app, api: crearAPI(app) };
  }
  const login = (api: ReturnType<typeof crearAPI>, clave: string) =>
    api.request('/login', { method: 'POST', headers: JSON_H, body: JSON.stringify({ clave }) });

  it('sin sesión no devuelve datos', async () => {
    const { api } = await apiConClave();
    expect((await api.request('/resumen')).status).toBe(401);
    expect((await api.request('/exportar')).status).toBe(401);
  });

  it('sin contraseña configurada tampoco, salvo que se permita explícitamente (localhost)', async () => {
    expect((await crearAPI(await appConDatos()).request('/resumen')).status).toBe(401);
  });

  it('login correcto: cookie HttpOnly + SameSite=Strict y acceso a los datos', async () => {
    const { api, app } = await apiConClave();
    const r = await login(api, 'una-clave-larga-y-segura');
    const cookie = r.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    const sesion = cookie.split(';')[0];
    expect((await api.request('/resumen', { headers: { cookie: sesion } })).status).toBe(200);
    // logout invalida la sesión en el servidor
    await api.request('/logout', { method: 'POST', headers: { cookie: sesion, ...JSON_H } });
    expect((await api.request('/resumen', { headers: { cookie: sesion } })).status).toBe(401);
    expect(app.db.prepare("SELECT evento FROM auditoria WHERE evento = 'login'").all()).toHaveLength(1);
  });

  it('bloquea la fuerza bruta y audita los intentos fallidos', async () => {
    const { api, app } = await apiConClave();
    for (let i = 0; i < 5; i++) expect((await login(api, 'incorrecta')).status).toBe(401);
    expect((await login(api, 'una-clave-larga-y-segura')).status).toBe(429);
    expect(app.db.prepare("SELECT * FROM auditoria WHERE evento = 'login_fallido'").all()).toHaveLength(5);
  });

  it('rechaza formularios enviados desde otro sitio (CSRF)', async () => {
    const api = crearAPI(await appConDatos(), { permitirSinClave: true });
    const fd = new FormData();
    fd.append('archivo', new File(['Fecha;Detalle;Importe\n01/12/2026;X;-1,00\n'], 'x.csv'));
    const r = await api.request('http://localhost/importar', { method: 'POST', body: fd, headers: { origin: 'https://sitio-malicioso.com' } });
    expect(r.status).toBe(403);
  });

  it('borrar todo exige una confirmación explícita', async () => {
    const api = crearAPI(await appConDatos(), { permitirSinClave: true });
    const borrar = (confirmacion: string) => api.request('/borrar-datos', { method: 'POST', headers: JSON_H, body: JSON.stringify({ confirmacion }) });
    expect((await borrar('si')).status).toBe(400);
    expect((await borrar('BORRAR TODO')).status).toBe(200);
    expect(await (await api.request('/movimientos')).json()).toEqual([]);
  });

  it('no expone detalles de errores internos', async () => {
    const app = await appConDatos();
    app.db.close(); // fuerza un error inesperado
    const r = await crearAPI(app, { permitirSinClave: true }).request('/resumen');
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: 'Error interno' });
  });
});

describe('archivos subidos', () => {
  it('verifica el contenido real, no la extensión', () => {
    expect(() => validarArchivo('resumen.pdf', Buffer.from('<html>no soy un pdf</html>'))).toThrow(/PDF válido/);
    expect(() => validarArchivo('datos.csv', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]))).toThrow(/CSV/);
    expect(() => validarArchivo('datos.csv', Buffer.from('fecha;monto\n'))).not.toThrow();
  });
});

describe('el agente no modifica datos sin confirmación (humano en el loop)', () => {
  it('una herramienta que escribe queda pendiente y solo se ejecuta al confirmar desde la misma sesión', async () => {
    const { cliente } = clienteFalso([
      { stop: 'tool_use', content: [usoHerramienta('a', 'definir_presupuesto', { categoria: 'Transporte', monto_mensual: 50_000 })] },
      { stop: 'end_turn', content: [texto('Te propongo un presupuesto de $ 50.000 para Transporte.')] },
    ]);
    const app = await appConDatos(cliente);
    const api = crearAPI(app, { permitirSinClave: true });
    const r = await (await api.request('/chat', { method: 'POST', headers: JSON_H, body: JSON.stringify({ mensaje: 'poné 50 mil de presupuesto en transporte', sesion: 's1' }) })).json();
    expect(r.pendientes).toHaveLength(1);
    const presupuesto = () => app.db.prepare("SELECT * FROM presupuestos WHERE categoria = 'Transporte'").get();
    expect(presupuesto()).toBeUndefined(); // todavía no se ejecutó

    const confirmar = (sesion: string) =>
      api.request(`/acciones/${r.pendientes[0].id}/confirmar`, { method: 'POST', headers: JSON_H, body: JSON.stringify({ sesion }) });
    expect((await confirmar('otra-sesion')).status).toBe(404); // otra sesión no puede confirmarla
    expect((await confirmar('s1')).status).toBe(200);
    expect(presupuesto()).toMatchObject({ monto_mensual: 50_000 });
    expect((await confirmar('s1')).status).toBe(404); // no se puede reutilizar
  });

  it('un texto malicioso dentro de un movimiento no puede hacer que el agente borre o cambie datos solo', async () => {
    // Simula que el modelo "obedece" una instrucción inyectada en una descripción: igual no se ejecuta.
    const { cliente } = clienteFalso([
      { stop: 'tool_use', content: [usoHerramienta('a', 'recategorizar', { comercio: 'Coto', categoria: 'Otros' })] },
      { stop: 'end_turn', content: [texto('ok')] },
    ]);
    const app = await appConDatos(cliente);
    const r = await new Agente(cliente, app.ctx).responder('resumime el mes');
    expect(r.pendientes).toHaveLength(1);
    expect(listarMovimientos(app.db, { comercio: 'Coto' }).every((m) => m.categoria === 'Supermercado')).toBe(true);
  });
});
