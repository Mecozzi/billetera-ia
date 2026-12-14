import { redondear } from '../core/formato.js';
import type { Movimiento } from '../core/tipos.js';

export interface Suscripcion {
  comercio: string;
  tipo: 'suscripcion' | 'servicio';
  moneda: 'ARS' | 'USD';
  montoActual: number;
  montoAnterior: number | null;
  ultimoAumentoPct: number | null;
  fechaUltimoAumento: string | null;
  aumentoDesdeInicioPct: number;
  primerCobro: string;
  ultimoCobro: string;
  proximoCobroEstimado: string;
  cobros: number;
  activa: boolean;
  costoAnualEstimado: number;
}

const DIA = 86_400_000;
const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DIA);

function sumarUnMes(fecha: string): string {
  const d = new Date(fecha + 'T00:00:00Z');
  const dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return d.toISOString().slice(0, 10);
}

/**
 * Detecta débitos recurrentes mensuales sin depender de la categoría:
 * mismo comercio, ~1 cobro por mes (intervalos de 25–35 días) y montos parecidos (se toleran aumentos).
 */
export function detectarSuscripciones(movs: Movimiento[], hoy: string): Suscripcion[] {
  const porComercio = new Map<string, Movimiento[]>();
  for (const m of movs) {
    if (m.tipo !== 'gasto' || (m.cuotasTotal ?? 0) > 1) continue;
    const k = `${m.comercio}|${m.moneda}`;
    porComercio.set(k, [...(porComercio.get(k) ?? []), m]);
  }
  const res: Suscripcion[] = [];
  for (const [, lista] of porComercio) {
    const cobros = [...lista].sort((a, b) => a.fecha.localeCompare(b.fecha));
    const esCategoriaSuscripcion = cobros[0].categoria === 'Suscripciones';
    if (cobros.length < (esCategoriaSuscripcion ? 2 : 3)) continue;
    const intervalos = cobros.slice(1).map((c, i) => dias(cobros[i].fecha, c.fecha));
    const mensuales = intervalos.filter((d) => d >= 25 && d <= 35).length;
    if (mensuales / intervalos.length < 0.75) continue;
    const montos = cobros.map((c) => c.monto);
    const max = Math.max(...montos);
    const min = Math.min(...montos);
    if (max / min > 2) continue;
    // Una suscripción cobra un monto fijo que cambia "a escalones" (aumentos). Un servicio (luz, gas, internet)
    // se debita todos los meses pero con monto variable. Cualquier otra cosa mensual es un hábito, no un débito.
    const iguales = cobros.slice(1).filter((c, i) => Math.abs(c.monto - cobros[i].monto) / cobros[i].monto <= 0.01).length;
    const esFijo = iguales / (cobros.length - 1) >= 0.5;
    const esServicio = ['Servicios del hogar', 'Impuestos y comisiones'].includes(cobros[0].categoria);
    if (!esFijo && !esServicio) continue;

    const ultimo = cobros[cobros.length - 1];
    let anterior: Movimiento | null = null;
    let cambio: Movimiento | null = null;
    for (let i = cobros.length - 2; i >= 0; i--) {
      if (Math.abs(cobros[i].monto - ultimo.monto) / ultimo.monto > 0.01) {
        anterior = cobros[i];
        cambio = cobros[i + 1];
        break;
      }
    }
    const pct = (a: number, b: number) => redondear(((b - a) / a) * 100, 1);
    res.push({
      comercio: ultimo.comercio,
      tipo: esFijo ? 'suscripcion' : 'servicio',
      moneda: ultimo.moneda,
      montoActual: ultimo.monto,
      montoAnterior: anterior?.monto ?? null,
      ultimoAumentoPct: anterior ? pct(anterior.monto, ultimo.monto) : null,
      fechaUltimoAumento: cambio?.fecha ?? null,
      aumentoDesdeInicioPct: pct(cobros[0].monto, ultimo.monto),
      primerCobro: cobros[0].fecha,
      ultimoCobro: ultimo.fecha,
      proximoCobroEstimado: sumarUnMes(ultimo.fecha),
      cobros: cobros.length,
      activa: dias(ultimo.fecha, hoy) <= 40,
      costoAnualEstimado: redondear(ultimo.monto * 12),
    });
  }
  return res.sort((a, b) => Number(b.activa) - Number(a.activa) || b.costoAnualEstimado - a.costoAnualEstimado);
}
