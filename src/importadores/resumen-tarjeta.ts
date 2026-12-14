import { parsearFecha, parsearMonto } from '../core/formato.js';
import type { MovimientoNuevo } from '../core/tipos.js';

// Línea típica de resumen de tarjeta argentino:
// "12-10-26  FRAVEGA SACIF            C.03/12    45.833,25"
// "05/11/26  NETFLIX.COM                                     10,99"   <- columna dólares
const LINEA =
  /^\s*(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}|\d{1,2}[/\-.]\d{1,2})\s+(?:\d{6}\s+)?(.+?)\s+(?:C\.?\s?(\d{1,2})\/(\d{1,2})\s+)?(-?[\d.]*\d,\d{2}-?)(?:\s+(-?[\d.]*\d,\d{2}-?))?\s*$/;

const IGNORAR = /SALDO ANTERIOR|SU PAGO|PAGO EN PESOS|PAGO EN DOLARES|TOTAL CONSUMOS|SALDO ACTUAL|PAGO MINIMO|LIMITE DE COMPRA|TASAS|CFTEA|TNA|TEM/i;

/**
 * Parser del texto de un resumen de tarjeta de crédito (Visa/Master de bancos argentinos).
 * Detecta cuotas ("C.03/12") y la columna de dólares. Los pagos y saldos se ignoran.
 * Si una línea tiene un solo importe y el resumen trae columna USD, se asume pesos.
 */
export function parsearTextoResumen(texto: string, origen: string, anioPorDefecto = new Date().getFullYear()) {
  const movimientos: MovimientoNuevo[] = [];
  const descartadas: string[] = [];
  for (const linea of texto.split(/\r?\n/)) {
    if (!linea.trim()) continue;
    if (IGNORAR.test(linea)) continue;
    const m = linea.match(LINEA);
    if (!m) continue;
    const [, fecha, desc, cuota, total, imp1, imp2] = m;
    try {
      // Con dos importes: el primero es pesos y el segundo dólares; uno de los dos suele venir vacío,
      // así que si hay un solo importe decidimos por la posición (columna) en la línea.
      let monto = parsearMonto(imp1);
      let moneda: 'ARS' | 'USD' = 'ARS';
      if (imp2) {
        const usd = parsearMonto(imp2);
        if (monto === 0 && usd !== 0) ((monto = usd), (moneda = 'USD'));
      } else if (linea.length > 70 && linea.lastIndexOf(imp1) > 60 && /USD|U\$S|\.COM|INTERNACIONAL/i.test(desc)) {
        moneda = 'USD';
      }
      if (monto === 0) continue;
      movimientos.push({
        fecha: parsearFecha(fecha, anioPorDefecto),
        descripcion: desc.trim().replace(/\s{2,}/g, ' '),
        monto: Math.abs(monto),
        moneda,
        tipo: monto < 0 ? 'ingreso' : 'gasto', // en tarjeta, negativo = devolución/bonificación
        cuotaActual: cuota ? Number(cuota) : null,
        cuotasTotal: total ? Number(total) : null,
        origen,
      });
    } catch {
      descartadas.push(linea);
    }
  }
  return { movimientos, descartadas };
}

export async function parsearPDFResumen(buffer: Buffer, origen: string, anioPorDefecto?: number) {
  // Import dinámico: pdf-parse lee un archivo de prueba si se importa en el top-level de algunos bundles.
  const pdf = (await import('pdf-parse/lib/pdf-parse.js')).default as (b: Buffer) => Promise<{ text: string }>;
  const { text } = await pdf(buffer);
  return parsearTextoResumen(text, origen, anioPorDefecto);
}
