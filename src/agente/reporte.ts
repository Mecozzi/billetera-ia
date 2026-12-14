import type { App } from '../app.js';
import { mesDe, pesos, sumarMeses } from '../core/formato.js';
import { ejecutarHerramienta } from './herramientas.js';
import type { ResumenMes } from '../analisis/resumen.js';
import type { Anomalia } from '../analisis/anomalias.js';
import type { Suscripcion } from '../analisis/suscripciones.js';

/**
 * Reporte del mes que cerró. Si hay IA, el agente lo redacta con sus herramientas;
 * si no, se arma un reporte determinístico con los mismos datos (el bot sigue siendo útil sin API key).
 */
export async function reporteMensual(app: App, mes = sumarMeses(mesDe(app.ctx.hoy()), -1)): Promise<string> {
  if (app.agente) {
    const r = await app.agente.responder(
      `Armame el reporte de ${mes}: cuánto gasté y en qué, contra el mes anterior en términos reales, suscripciones que aumentaron más que la inflación, anomalías y cómo vienen las cuotas de los próximos meses. Cerrá con una sola recomendación concreta.`,
    );
    return r.texto;
  }
  const res = (await ejecutarHerramienta('resumen_mes', { mes }, app.ctx)).resultado as ResumenMes;
  const anom = (await ejecutarHerramienta('anomalias', { mes }, app.ctx)).resultado as Anomalia[];
  const subs = ((await ejecutarHerramienta('suscripciones', {}, app.ctx)).resultado as Suscripcion[]).filter(
    (s) => s.fechaUltimoAumento && mesDe(s.fechaUltimoAumento) === mes,
  );
  const lineas = [
    `📊 Resumen de ${mes}`,
    `Gastaste ${pesos(res.gastosARS)}${res.vsMesAnteriorPct !== null ? ` (${res.vsMesAnteriorPct > 0 ? '+' : ''}${res.vsMesAnteriorPct}% vs mes anterior)` : ''}.`,
    ...res.porCategoria.slice(0, 4).map((c) => `• ${c.categoria}: ${pesos(c.total)} (${c.pctDelTotal}%)`),
    ...subs.map((s) => `⬆️ ${s.comercio} aumentó ${s.ultimoAumentoPct}%: ahora ${pesos(s.montoActual)}`),
    ...anom.slice(0, 3).map((a) => `⚠️ ${a.detalle}`),
  ];
  return lineas.join('\n');
}
