import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { csrf } from "hono/csrf";
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { App } from '../app.js';
import { auditar, borrarMovimiento, categorizarComercio, editarMovimiento, insertarMovimientos, listarMovimientos, rangoDeDatos } from '../core/db.js';
import { config } from '../core/config.js';
import { cerrarSesion, crearSesion, duracionSesionSegundos, hayClave, sesionValida, verificarClave } from '../seguridad/auth.js';
import { Limitador } from '../seguridad/limites.js';
import { mesDe, rangoMeses, sumarMeses } from '../core/formato.js';
import { CATEGORIAS } from '../core/tipos.js';
import { ejecutarHerramienta } from '../agente/herramientas.js';
import { importarArchivo } from '../importadores/index.js';
import { compararMeses, totalesPorMes } from '../analisis/resumen.js';
import { ajustarPorInflacion } from '../analisis/inflacion.js';

export interface OpcionesAPI {
  /** Sin contraseña configurada, ¿se permite el acceso? Solo tiene sentido escuchando en localhost para desarrollo. */
  permitirSinClave?: boolean;
  /** IP del cliente (la provee el servidor HTTP). */
  ipDe?: (c: Context) => string;
}

const COOKIE = 'billetera_sesion';

/** API REST que consume el dashboard. Las consultas reutilizan las mismas herramientas que usa el agente. */
export function crearAPI(app: App, opciones: OpcionesAPI = {}) {
  const api = new Hono();
  const ipDe = opciones.ipDe ?? (() => 'local');
  const limiteLogin = new Limitador(5, 15 * 60 * 1000); // 5 intentos cada 15 minutos por IP
  const limiteChat = new Limitador(20, 60 * 1000); // el chat cuesta plata: 20 mensajes por minuto
  const limiteImport = new Limitador(10, 60 * 1000);

  // CSRF: rechaza formularios (multipart / urlencoded) enviados desde otro origen.
  // Los pedidos JSON entre orígenes ya los frena el navegador: la API no habilita CORS.
  api.use('*', csrf());
  api.use('*', async (c, next) => {
    const limite = c.req.path.endsWith('/importar') ? 10 * 1024 * 1024 : 32 * 1024;
    return bodyLimit({ maxSize: limite, onError: (c) => c.json({ error: 'Pedido demasiado grande' }, 413) })(c, next);
  });

  // --- Autenticación -------------------------------------------------------
  api.get('/sesion', (c) =>
    c.json({ requiereClave: hayClave(app.db), autenticado: !hayClave(app.db) ? !!opciones.permitirSinClave : sesionValida(app.db, getCookie(c, COOKIE)) }),
  );

  api.post('/login', async (c) => {
    const ip = ipDe(c);
    const espera = limiteLogin.consumir(ip);
    if (espera) return c.json({ error: `Demasiados intentos. Probá de nuevo en ${Math.ceil(espera / 60)} min.` }, 429);
    const { clave } = z.object({ clave: z.string().max(200) }).parse(await c.req.json());
    if (!(await verificarClave(app.db, clave))) {
      auditar(app.db, 'login_fallido', undefined, ip);
      return c.json({ error: 'Contraseña incorrecta' }, 401);
    }
    limiteLogin.reiniciar(ip);
    auditar(app.db, 'login', undefined, ip);
    setCookie(c, COOKIE, crearSesion(app.db), {
      httpOnly: true, // inaccesible desde JavaScript: un XSS no puede robarla
      sameSite: 'Strict', // no viaja en pedidos iniciados desde otros sitios
      secure: config.cookieSegura,
      path: '/',
      maxAge: duracionSesionSegundos,
    });
    return c.json({ ok: true });
  });

  api.post('/logout', (c) => {
    cerrarSesion(app.db, getCookie(c, COOKIE));
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  // Todo lo demás requiere sesión.
  api.use('*', async (c, next) => {
    const autorizado = hayClave(app.db) ? sesionValida(app.db, getCookie(c, COOKIE)) : !!opciones.permitirSinClave;
    if (!autorizado) return c.json({ error: 'No autenticado' }, 401);
    await next();
  });
  const herramienta = async (nombre: string, input: unknown) => {
    const r = await ejecutarHerramienta(nombre, input, app.ctx);
    if (!r.ok) throw new Error(String(r.resultado));
    return r.resultado;
  };

  api.onError((err, c) => {
    if (err instanceof HTTPException) return err.message ? c.json({ error: err.message }, err.status) : err.getResponse();
    // Errores de validación y de negocio vuelven al cliente; los inesperados no exponen detalles internos.
    if (err instanceof z.ZodError) return c.json({ error: 'Datos inválidos', detalle: err.issues.map((i) => i.message) }, 400);
    if (err instanceof Error && /^(El |La |No |Archivo|Formato|Falta|Pasá|Indicá|Parámetros)/.test(err.message)) return c.json({ error: err.message }, 400);
    console.error('[api]', err);
    return c.json({ error: 'Error interno' }, 500);
  });

  api.get('/estado', (c) => c.json({ ...rangoDeDatos(app.db), hoy: app.ctx.hoy(), chatDisponible: !!app.agente, categorias: CATEGORIAS }));
  api.get('/resumen', async (c) => c.json(await herramienta('resumen_mes', { mes: c.req.query('mes') })));
  api.get('/suscripciones', async (c) => c.json(await herramienta('suscripciones', { solo_activas: c.req.query('todas') !== '1' })));
  api.get('/cuotas', async (c) => c.json(await herramienta('cuotas_pendientes', {})));
  api.get('/anomalias', async (c) => c.json(await herramienta('anomalias', { mes: c.req.query('mes') })));
  api.get('/proyeccion', async (c) => c.json(await herramienta('proyeccion_mes', {})));
  api.get('/proximos-meses', async (c) => c.json(await herramienta('proyeccion_proximos_meses', { meses: Number(c.req.query('meses') ?? 4) })));
  api.get('/presupuestos', async (c) => c.json(await herramienta('estado_presupuestos', {})));
  api.get('/metas', async (c) => c.json(await herramienta('estado_metas', {})));

  /** Meses que tienen movimientos, del más nuevo al más viejo (para el selector del dashboard). */
  api.get('/meses', (c) =>
    c.json((app.db.prepare("SELECT DISTINCT substr(fecha, 1, 7) AS mes FROM movimientos ORDER BY mes DESC").all() as Array<{ mes: string }>).map((r) => r.mes)),
  );

  api.get('/comparar', async (c) => {
    const { a, b } = z.object({ a: z.string().regex(/^\d{4}-\d{2}$/), b: z.string().regex(/^\d{4}-\d{2}$/) }).parse(c.req.query());
    const { serie } = await app.ctx.mercado.inflacionMensual();
    return c.json(compararMeses(listarMovimientos(app.db), a, b, serie));
  });

  api.get('/movimientos', (c) => {
    const q = c.req.query();
    return c.json(
      listarMovimientos(app.db, {
        desde: q.desde,
        hasta: q.hasta,
        categoria: q.categoria,
        texto: q.texto,
        limite: Math.min(Number(q.limite ?? 200), 1000),
      }),
    );
  });

  // ---- Carga y corrección a mano ----
  const FECHA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
  const MONTO = z.number().positive().max(1e12);
  const DESC = z.string().trim().min(1).max(120);

  api.post('/movimientos', async (c) => {
    const m = z
      .object({ fecha: FECHA, descripcion: DESC, monto: MONTO, tipo: z.enum(['gasto', 'ingreso']), categoria: z.enum(CATEGORIAS), moneda: z.enum(['ARS', 'USD']).default('ARS') })
      .parse(await c.req.json());
    const r = insertarMovimientos(app.db, [{ ...m, origen: 'manual', manual: true }]);
    auditar(app.db, 'movimiento_manual', { id: r.ids[0], categoria: m.categoria }, ipDe(c));
    return c.json({ id: r.ids[0] }, 201);
  });

  api.patch('/movimientos/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const cambios = z
      .object({ fecha: FECHA, descripcion: DESC, monto: MONTO, tipo: z.enum(['gasto', 'ingreso']), categoria: z.enum(CATEGORIAS), aplicarAlComercio: z.boolean() })
      .partial()
      .parse(await c.req.json());
    const { aplicarAlComercio, ...resto } = cambios;
    const mov = editarMovimiento(app.db, id, resto);
    if (!mov) throw new HTTPException(404, { message: 'No existe ese movimiento' });
    let afectados = 1;
    if (aplicarAlComercio && resto.categoria) afectados = categorizarComercio(app.db, mov.comercio, resto.categoria);
    auditar(app.db, 'movimiento_editado', { id, campos: Object.keys(resto), aplicarAlComercio: !!aplicarAlComercio }, ipDe(c));
    return c.json({ movimiento: mov, afectados });
  });

  api.delete('/movimientos/:id{[0-9]+}', (c) => {
    const id = Number(c.req.param('id'));
    if (!borrarMovimiento(app.db, id)) throw new HTTPException(404, { message: 'No existe ese movimiento' });
    auditar(app.db, 'movimiento_borrado', { id }, ipDe(c));
    return c.json({ ok: true });
  });

  /** Evolución mensual: gasto nominal vs gasto expresado en pesos de hoy (descontando inflación). */
  api.get('/evolucion', async (c) => {
    const { hasta } = rangoDeDatos(app.db);
    if (!hasta) return c.json([]);
    // El mes en curso está incompleto: la serie termina en el último mes cerrado.
    const fin = mesDe(hasta) >= mesDe(app.ctx.hoy()) ? sumarMeses(mesDe(app.ctx.hoy()), -1) : mesDe(hasta);
    const meses = rangoMeses(sumarMeses(fin, -(Number(c.req.query('meses') ?? 6) - 1)), fin);
    const totales = totalesPorMes(listarMovimientos(app.db));
    const { serie, fuente } = await app.ctx.mercado.inflacionMensual();
    return c.json(
      meses.filter((mes) => totales.has(mes)).map((mes) => {
        const t = totales.get(mes) ?? { gastos: 0, ingresos: 0 };
        return { mes, gastos: t.gastos, ingresos: t.ingresos, gastosEnPesosDeHoy: ajustarPorInflacion(t.gastos, mes, fin, serie).montoAjustado, fuente };
      }),
    );
  });

  api.patch('/comercios/:comercio/categoria', async (c) => {
    const { categoria } = z.object({ categoria: z.enum(CATEGORIAS) }).parse(await c.req.json());
    auditar(app.db, 'recategorizacion', { comercio: c.req.param('comercio'), categoria }, ipDe(c));
    return c.json(await herramienta('recategorizar', { comercio: c.req.param('comercio'), categoria }));
  });

  api.post('/importar', async (c) => {
    if (limiteImport.consumir(ipDe(c))) return c.json({ error: 'Demasiadas importaciones seguidas' }, 429);
    const body = await c.req.parseBody();
    const archivo = body.archivo;
    if (!(archivo instanceof File)) return c.json({ error: 'Falta el archivo (campo "archivo")' }, 400);
    if (archivo.size > 10 * 1024 * 1024) return c.json({ error: 'Archivo demasiado grande (máx. 10 MB)' }, 413);
    const r = await importarArchivo(app.db, app.ia, archivo.name, Buffer.from(await archivo.arrayBuffer()));
    auditar(app.db, 'importacion', { archivo: archivo.name, insertados: r.insertados, duplicados: r.duplicados }, ipDe(c));
    return c.json(r);
  });

  api.post('/chat', async (c) => {
    if (!app.agente) return c.json({ error: 'Configurá ANTHROPIC_API_KEY para usar el chat.' }, 503);
    const { mensaje, sesion } = z.object({ mensaje: z.string().min(1).max(2000), sesion: z.string().max(100).default('web') }).parse(await c.req.json());
    const espera = limiteChat.consumir(ipDe(c));
    if (espera) return c.json({ error: `Muchos mensajes seguidos, esperá ${espera} s.` }, 429);
    const r = await app.agente.responder(mensaje, app.sesiones.historial(sesion));
    app.sesiones.agregar(sesion, mensaje, r.texto);
    app.pendientes.registrar(sesion, r.pendientes);
    return c.json(r);
  });

  // Acciones que propuso el agente: solo se ejecutan si la persona las confirma, desde la misma sesión.
  api.post('/acciones/:id/:decision{confirmar|cancelar}', async (c) => {
    const { sesion } = z.object({ sesion: z.string().max(100) }).parse(await c.req.json());
    const accion = app.pendientes.tomar(c.req.param('id'), sesion);
    if (!accion) return c.json({ error: 'La acción no existe, venció o ya se usó.' }, 404);
    if (c.req.param('decision') === 'cancelar') return c.json({ ok: true, cancelada: true });
    const r = await ejecutarHerramienta(accion.herramienta, accion.input, app.ctx);
    auditar(app.db, 'accion_confirmada', { herramienta: accion.herramienta, input: accion.input, ok: r.ok }, ipDe(c));
    return c.json(r, r.ok ? 200 : 400);
  });

  // --- Tus datos son tuyos: exportar todo y borrar todo ---------------------
  api.get('/exportar', (c) => {
    auditar(app.db, 'exportacion', undefined, ipDe(c));
    c.header('Content-Disposition', 'attachment; filename="billetera-ia-export.json"');
    return c.json({
      exportadoEn: new Date().toISOString(),
      movimientos: listarMovimientos(app.db),
      presupuestos: app.db.prepare('SELECT * FROM presupuestos').all(),
      metas: app.db.prepare('SELECT * FROM metas').all(),
      reglasDeCategorias: app.db.prepare('SELECT comercio, categoria, origen FROM reglas_comercio').all(),
    });
  });

  api.post('/borrar-datos', async (c) => {
    z.object({ confirmacion: z.literal('BORRAR TODO') }).parse(await c.req.json());
    app.db.transaction(() => {
      for (const t of ['movimientos', 'reglas_comercio', 'presupuestos', 'metas', 'cache_externa']) app.db.prepare(`DELETE FROM ${t}`).run();
    })();
    auditar(app.db, 'datos_borrados', undefined, ipDe(c));
    return c.json({ ok: true });
  });

  api.get('/auditoria', (c) => c.json(app.db.prepare('SELECT * FROM auditoria ORDER BY id DESC LIMIT 200').all()));

  api.delete('/chat/:sesion', (c) => (app.sesiones.limpiar(c.req.param('sesion')), c.json({ ok: true })));
  return api;
}
