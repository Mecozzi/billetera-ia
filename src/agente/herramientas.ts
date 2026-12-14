import { z } from 'zod';
import type Anthropic from '@anthropic-ai/sdk';
import type { DB } from '../core/db.js';
import { listarMovimientos, rangoDeDatos } from '../core/db.js';
import { recategorizarComercio } from '../core/categorizador.js';
import { mesDe, redondear } from '../core/formato.js';
import { CATEGORIAS, type Movimiento } from '../core/tipos.js';
import type { DatosMercado, TipoDolar } from '../externos/mercado.js';
import { detectarAnomalias } from '../analisis/anomalias.js';
import { analizarCuotas } from '../analisis/cuotas.js';
import { ajustarPorInflacion, variacionReal } from '../analisis/inflacion.js';
import { definirMeta, definirPresupuesto, estadoMetas, estadoPresupuestos, simularAhorro } from '../analisis/planificacion.js';
import { proyectarMes } from '../analisis/proyeccion.js';
import { proyectarFlujo } from '../analisis/flujo.js';
import { agrupar, esGastoARS, resumenMes } from '../analisis/resumen.js';
import { detectarSuscripciones } from '../analisis/suscripciones.js';

export interface Contexto {
  db: DB;
  mercado: DatosMercado;
  hoy: () => string;
}

export interface Herramienta<S extends z.ZodObject = z.ZodObject> {
  nombre: string;
  descripcion: string;
  esquema: S;
  /** true si modifica datos: el MCP lo marca como destructivo y la web pide confirmación. */
  escribe?: boolean;
  ejecutar(input: z.infer<S>, ctx: Contexto): Promise<unknown> | unknown;
}

const def = <S extends z.ZodObject>(h: Herramienta<S>) => h as unknown as Herramienta;

const mesSchema = z.string().regex(/^\d{4}-\d{2}$/).describe("Mes 'YYYY-MM'");
const fechaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Fecha 'YYYY-MM-DD'");
const tipoDolar = z.enum(['oficial', 'blue', 'mep', 'tarjeta']).default('mep');
const categoria = z.enum(CATEGORIAS);

const todos = (ctx: Contexto) => listarMovimientos(ctx.db);
const ultimoMesConDatos = (ctx: Contexto) => mesDe(rangoDeDatos(ctx.db).hasta ?? ctx.hoy());

export const HERRAMIENTAS: Herramienta[] = [
  def({
    nombre: 'contexto_datos',
    descripcion: 'Rango de fechas con datos, cantidad de movimientos y categorías válidas. Usala si no sabés qué período hay cargado.',
    esquema: z.object({}),
    ejecutar: (_i, ctx) => ({ ...rangoDeDatos(ctx.db), hoy: ctx.hoy(), categorias: CATEGORIAS }),
  }),
  def({
    nombre: 'resumen_mes',
    descripcion: 'Resumen de un mes: total gastado e ingresado en pesos, gastos en dólares, desglose por categoría con variación contra el mes anterior (si el mes está en curso, contra los mismos días del mes anterior) y comercios donde más se gastó.',
    esquema: z.object({ mes: mesSchema.optional().describe('Por defecto, el último mes con datos') }),
    ejecutar: ({ mes }, ctx) => resumenMes(todos(ctx), mes ?? ultimoMesConDatos(ctx), ctx.hoy()),
  }),
  def({
    nombre: 'buscar_movimientos',
    descripcion: 'Busca movimientos con filtros y devuelve la lista (hasta `limite`) más el total y la cantidad de TODOS los que coinciden.',
    esquema: z.object({
      desde: fechaSchema.optional(),
      hasta: fechaSchema.optional(),
      categoria: categoria.optional(),
      comercio: z.string().optional().describe('Nombre o parte del nombre del comercio'),
      texto: z.string().optional(),
      tipo: z.enum(['gasto', 'ingreso']).optional(),
      monto_min: z.number().optional(),
      monto_max: z.number().optional(),
      limite: z.number().int().min(1).max(100).default(20),
    }),
    ejecutar: (i, ctx) => {
      const filtro = { desde: i.desde, hasta: i.hasta, categoria: i.categoria, comercio: i.comercio, texto: i.texto, tipo: i.tipo, montoMin: i.monto_min, montoMax: i.monto_max };
      const lista = listarMovimientos(ctx.db, filtro);
      const ars = lista.filter((m) => m.moneda === 'ARS');
      return {
        cantidad: lista.length,
        totalARS: redondear(ars.reduce((s, m) => s + (m.tipo === 'gasto' ? m.monto : -m.monto), 0)),
        totalUSD: redondear(lista.filter((m) => m.moneda === 'USD').reduce((s, m) => s + m.monto, 0)),
        movimientos: lista.slice(0, i.limite).map(compacto),
      };
    },
  }),
  def({
    nombre: 'gastos_agrupados',
    descripcion: 'Total de gastos en pesos de un período agrupado por categoría, comercio o mes. Ideal para rankings y evolución.',
    esquema: z.object({
      desde: fechaSchema,
      hasta: fechaSchema,
      agrupar_por: z.enum(['categoria', 'comercio', 'mes']),
      categoria: categoria.optional().describe('Restringir a una categoría'),
    }),
    ejecutar: (i, ctx) => {
      const gastos = listarMovimientos(ctx.db, { desde: i.desde, hasta: i.hasta, categoria: i.categoria }).filter(esGastoARS);
      const clave = i.agrupar_por === 'mes' ? (m: Movimiento) => mesDe(m.fecha) : (m: Movimiento) => m[i.agrupar_por as 'categoria' | 'comercio'];
      const grupos = agrupar(gastos, clave);
      if (i.agrupar_por === 'mes') grupos.sort((a, b) => a.clave.localeCompare(b.clave));
      return { total: redondear(gastos.reduce((s, m) => s + m.monto, 0)), grupos: grupos.slice(0, 30) };
    },
  }),
  def({
    nombre: 'suscripciones',
    descripcion: 'Detecta débitos recurrentes mensuales (streaming, apps, gimnasio, servicios), sus aumentos de precio, costo anual y próximo cobro. Incluye cuánto aumentó cada una contra la inflación del mismo período.',
    esquema: z.object({ solo_activas: z.boolean().default(true) }),
    ejecutar: async ({ solo_activas }, ctx) => {
      const subs = detectarSuscripciones(todos(ctx), ctx.hoy()).filter((s) => !solo_activas || s.activa);
      const { serie } = await ctx.mercado.inflacionMensual();
      return subs.map((s) => ({
        ...s,
        inflacionMismoPeriodoPct:
          s.moneda === 'ARS' ? ajustarPorInflacion(100, mesDe(s.primerCobro), mesDe(s.ultimoCobro), serie).inflacionAcumuladaPct : null,
      }));
    },
  }),
  def({
    nombre: 'cuotas_pendientes',
    descripcion: 'Compras en cuotas vigentes: cuántas faltan, saldo pendiente, cuándo termina cada una y cuánto comprometen de cada mes futuro.',
    esquema: z.object({}),
    ejecutar: (_i, ctx) => analizarCuotas(todos(ctx), mesDe(ctx.hoy())),
  }),
  def({
    nombre: 'anomalias',
    descripcion: 'Busca gastos inusuales, posibles cobros duplicados y categorías que se dispararon contra el promedio, en un mes.',
    esquema: z.object({ mes: mesSchema.optional() }),
    ejecutar: ({ mes }, ctx) => detectarAnomalias(todos(ctx), mes ?? ultimoMesConDatos(ctx)),
  }),
  def({
    nombre: 'proyeccion_mes',
    descripcion: 'Proyecta cómo cierra el mes en curso: separa gastos fijos (suscripciones, cuotas) del variable proyectado al ritmo actual, y compara con el promedio.',
    esquema: z.object({}),
    ejecutar: (_i, ctx) => proyectarMes(todos(ctx), ctx.hoy()),
  }),
  def({
    nombre: 'proyeccion_proximos_meses',
    descripcion:
      'Flujo de caja de los próximos meses: ingresos esperados, cuotas (exactas, con número de cuota), suscripciones y servicios, gasto variable habitual, ahorro proyectado en pesos y dólares, qué cuotas terminan y cuánto liberan, y cuál es el mes más pesado. Para "¿cómo vengo el mes que viene?" o "¿cuándo me libero de cuotas?".',
    esquema: z.object({ meses: z.number().int().min(1).max(12).default(3) }),
    ejecutar: async ({ meses }, ctx) => {
      const { serie } = await ctx.mercado.inflacionMensual();
      const mep = await ctx.mercado.dolarActual('mep');
      return proyectarFlujo(todos(ctx), ctx.hoy(), meses, serie, mep.venta);
    },
  }),
  def({
    nombre: 'convertir_a_dolares',
    descripcion:
      'Convierte pesos a dólares. Con `monto` usa la cotización de hoy (o de `fecha`). Con `desde`/`hasta` (y opcional `categoria`/`comercio`) convierte CADA gasto a la cotización de su día: es la forma correcta de responder "¿cuánto gasté en dólares?".',
    esquema: z.object({
      monto: z.number().positive().optional(),
      fecha: fechaSchema.optional(),
      desde: fechaSchema.optional(),
      hasta: fechaSchema.optional(),
      categoria: categoria.optional(),
      comercio: z.string().optional(),
      tipo: tipoDolar,
    }),
    ejecutar: async (i, ctx) => {
      const tipo = i.tipo as TipoDolar;
      if (i.monto !== undefined) {
        const c = i.fecha ? await ctx.mercado.dolarEn(tipo, i.fecha) : await ctx.mercado.dolarActual(tipo);
        return { pesos: i.monto, dolares: redondear(i.monto / c.venta), cotizacion: c };
      }
      if (!i.desde || !i.hasta) throw new Error('Pasá `monto`, o bien `desde` y `hasta`.');
      const gastos = listarMovimientos(ctx.db, { desde: i.desde, hasta: i.hasta, categoria: i.categoria, comercio: i.comercio }).filter(esGastoARS);
      let usd = 0;
      for (const g of gastos) usd += g.monto / (await ctx.mercado.dolarEn(tipo, g.fecha)).venta;
      const pesosTot = gastos.reduce((s, g) => s + g.monto, 0);
      const hoy = await ctx.mercado.dolarActual(tipo);
      return {
        tipo,
        pesos: redondear(pesosTot),
        dolaresAlCambioDeCadaDia: redondear(usd),
        dolaresAlCambioDeHoy: redondear(pesosTot / hoy.venta),
        movimientos: gastos.length,
        fuente: hoy.fuente,
      };
    },
  }),
  def({
    nombre: 'cotizacion_dolar',
    descripcion: 'Cotización del dólar (oficial, blue, MEP o tarjeta) hoy o en una fecha.',
    esquema: z.object({ tipo: tipoDolar, fecha: fechaSchema.optional() }),
    ejecutar: (i, ctx) => (i.fecha ? ctx.mercado.dolarEn(i.tipo as TipoDolar, i.fecha) : ctx.mercado.dolarActual(i.tipo as TipoDolar)),
  }),
  def({
    nombre: 'ajustar_por_inflacion',
    descripcion: 'Lleva un monto en pesos de un mes a pesos de otro mes usando el IPC (INDEC). Sirve para "¿cuánto serían hoy esos $X?".',
    esquema: z.object({ monto: z.number().positive(), desde_mes: mesSchema, hasta_mes: mesSchema.optional() }),
    ejecutar: async (i, ctx) => {
      const { serie, fuente } = await ctx.mercado.inflacionMensual();
      return { ...ajustarPorInflacion(i.monto, i.desde_mes, i.hasta_mes ?? mesDe(ctx.hoy()), serie), fuente };
    },
  }),
  def({
    nombre: 'comparar_real',
    descripcion:
      'Compara el gasto de dos meses en términos NOMINALES y REALES (descontando inflación), total o de una categoría/comercio. Responde "¿gasto más o es la inflación?".',
    esquema: z.object({ mes_a: mesSchema, mes_b: mesSchema, categoria: categoria.optional(), comercio: z.string().optional() }),
    ejecutar: async (i, ctx) => {
      const total = (mes: string) =>
        listarMovimientos(ctx.db, { desde: `${mes}-01`, hasta: `${mes}-31`, categoria: i.categoria, comercio: i.comercio })
          .filter(esGastoARS)
          .reduce((s, m) => s + m.monto, 0);
      const a = total(i.mes_a);
      const b = total(i.mes_b);
      const { serie, fuente } = await ctx.mercado.inflacionMensual();
      return { mesA: { mes: i.mes_a, total: redondear(a) }, mesB: { mes: i.mes_b, total: redondear(b) }, ...variacionReal(a, i.mes_a, b, i.mes_b, serie), fuente };
    },
  }),
  def({
    nombre: 'estado_presupuestos',
    descripcion: 'Cómo viene cada presupuesto mensual: gastado, disponible, disponible por día y si vas rápido o te pasaste.',
    esquema: z.object({}),
    ejecutar: (_i, ctx) => estadoPresupuestos(ctx.db, todos(ctx), ctx.hoy()),
  }),
  def({
    nombre: 'definir_presupuesto',
    descripcion: 'Crea o cambia el presupuesto mensual en pesos de una categoría. Solo usala si el usuario lo pide explícitamente.',
    escribe: true,
    esquema: z.object({ categoria, monto_mensual: z.number().positive() }),
    ejecutar: (i, ctx) => (definirPresupuesto(ctx.db, i.categoria, i.monto_mensual), { ok: true, ...i }),
  }),
  def({
    nombre: 'simular_ahorro',
    descripcion: 'Simula cuánto ahorrarías por mes y por año recortando un % del gasto en una categoría o en comercios puntuales (100% = dejar de pagarlos), sobre el promedio de los últimos 3 meses, y su equivalente en dólares MEP.',
    esquema: z.object({
      categoria: categoria.optional(),
      comercios: z.array(z.string()).optional(),
      reduccion_pct: z.number().min(1).max(100).default(100),
    }),
    ejecutar: async (i, ctx) => {
      if (!i.categoria && !i.comercios?.length) throw new Error('Indicá una categoría o una lista de comercios.');
      const nombres = (i.comercios ?? []).map((c) => c.toLowerCase());
      const filtro = (m: Movimiento) =>
        (i.categoria ? m.categoria === i.categoria : true) && (nombres.length ? nombres.some((n) => m.comercio.toLowerCase().includes(n)) : true);
      const r = simularAhorro(todos(ctx), ctx.hoy(), filtro, i.reduccion_pct);
      const mep = await ctx.mercado.dolarActual('mep');
      return { ...r, ahorroAnualUSD: redondear(r.ahorroAnual / mep.venta), dolarMep: mep.venta };
    },
  }),
  def({
    nombre: 'estado_metas',
    descripcion: 'Metas de ahorro en dólares: cuánto falta, ahorro mensual necesario y si con el ahorro real de los últimos meses se llega.',
    esquema: z.object({}),
    ejecutar: async (_i, ctx) => estadoMetas(ctx.db, todos(ctx), ctx.hoy(), (await ctx.mercado.dolarActual('mep')).venta),
  }),
  def({
    nombre: 'definir_meta',
    descripcion: 'Crea o actualiza una meta de ahorro en dólares. Solo si el usuario lo pide.',
    escribe: true,
    esquema: z.object({ nombre: z.string().min(1), objetivo_usd: z.number().positive(), fecha_objetivo: fechaSchema, ahorrado_usd: z.number().min(0).default(0) }),
    ejecutar: (i, ctx) => (definirMeta(ctx.db, i.nombre, i.objetivo_usd, i.fecha_objetivo, i.ahorrado_usd), { ok: true, ...i }),
  }),
  def({
    nombre: 'recategorizar',
    descripcion: 'Cambia la categoría de TODOS los movimientos de un comercio y la recuerda para los próximos. Solo si el usuario lo pide.',
    escribe: true,
    esquema: z.object({ comercio: z.string().min(1), categoria }),
    ejecutar: (i, ctx) => ({ actualizados: recategorizarComercio(ctx.db, i.comercio, i.categoria), ...i }),
  }),
];

function compacto(m: Movimiento) {
  return {
    id: m.id,
    fecha: m.fecha,
    comercio: m.comercio,
    monto: m.monto,
    moneda: m.moneda,
    tipo: m.tipo,
    categoria: m.categoria,
    ...(m.cuotasTotal ? { cuota: `${m.cuotaActual}/${m.cuotasTotal}` } : {}),
  };
}

export const porNombre = new Map(HERRAMIENTAS.map((h) => [h.nombre, h]));

export function definicionesAnthropic(): Anthropic.Tool[] {
  return HERRAMIENTAS.map((h) => {
    const { $schema: _omit, ...schema } = z.toJSONSchema(h.esquema, { io: 'input' }) as Record<string, unknown>;
    return { name: h.nombre, description: h.descripcion, input_schema: schema as Anthropic.Tool.InputSchema };
  });
}

/** Valida la entrada con zod y ejecuta. Los errores vuelven como texto para que el modelo se corrija solo. */
export async function ejecutarHerramienta(nombre: string, input: unknown, ctx: Contexto): Promise<{ ok: boolean; resultado: unknown }> {
  const h = porNombre.get(nombre);
  if (!h) return { ok: false, resultado: `Herramienta desconocida: ${nombre}` };
  const parsed = h.esquema.safeParse(input ?? {});
  if (!parsed.success) return { ok: false, resultado: `Parámetros inválidos: ${parsed.error.message}` };
  try {
    return { ok: true, resultado: await h.ejecutar(parsed.data, ctx) };
  } catch (e) {
    return { ok: false, resultado: `Error: ${(e as Error).message}` };
  }
}

