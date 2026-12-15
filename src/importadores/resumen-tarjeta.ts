import { parsearFecha, parsearMonto } from '../core/formato.js';
import type { MovimientoNuevo } from '../core/tipos.js';

// Formatos de líneas que aparecen en resúmenes de bancos argentinos (ejemplos inventados):
//   "04.11.26  123456*  MERPAGO*TIENDA             Cuota 01/06      10.000,00"
//   "01.08.26  123456*  PAYU*AR*ZAPATERIA          C.04/06          10.000,00"
//   "13-08-26  *  TEATRO EJEMPLO                   04/06   000001    5.000,00"
//   "26-Oct-26 SERVICIO* WEB(USA,USD,  10,00)      00001            10,00"
//   "08.11.26  123456   APPLE.COM BILL ABCD1234 USD   2,99          2,99"
const FECHA = String.raw`\d{1,2}[/\-.]\d{1,2}(?:[/\-.]\d{2,4})?|\d{1,2}[-\s][A-Za-z]{3}[-\s]\d{2,4}`;
const IMPORTE = String.raw`-?[\d.]*\d,\d{2}-?`;
const LINEA = new RegExp(
  String.raw`^\s*(${FECHA})\s+(?:\*\s+)?(?:\d{4,8}[*A-Z]?\s+)?(.+?)\s+` +
    String.raw`(?:(?:C\.?|Cuota)\s?(\d{1,2})\/(\d{1,2})\s+|(\d{2})\/(\d{2})\s+)?` +
    String.raw`(?:\d{4,8}\s+)?(${IMPORTE})(?:\s+(${IMPORTE}))?\s*$`,
  'i',
);

const IGNORAR = /SALDO ANTERIOR|SU PAGO|PAGO EN PESOS|PAGO EN DOLARES|TOTAL CONSUMOS|TOTAL TITULAR|TOTAL ADICIONAL|SALDO ACTUAL|SALDO PENDIENTE|PAGO MINIMO|LIMITE DE COMPRA|TASAS|CFTEA|\bTNA\b|\bTEM\b|SUBTOTAL|Cuotas a vencer/i;
// Consumo en el exterior: "(USA,USD, 20,00)" o "(USA,ARS, 3699,00)" -> se cobra en la columna de dólares.
const EXTERIOR = /\([A-Z]{3},[A-Z]{3},|\bUSD\b|U\$S/;
const CIERRE = /(?:CIERRE ACTUAL|Estado del cuenta al|Cierre actual)\s*:?\s*(\d{1,2}[-\s/.][A-Za-z0-9]{2,3}[-\s/.]\d{2,4})/i;

/**
 * Parser del texto de un resumen de tarjeta de crédito.
 * - Detecta cuotas en sus distintas notaciones y consumos en dólares.
 * - Todo se imputa a la fecha de CIERRE del resumen: es el mes en que se paga. En las cuotas, además,
 *   el banco muestra la fecha de la compra original (p. ej. agosto para la cuota 4/6), que no sirve
 *   para el flujo. Así el "gasto de noviembre" coincide con lo que vino en los resúmenes de noviembre.
 * - Pagos, saldos y totales se ignoran.
 */
export function parsearTextoResumen(texto: string, origen: string, anioPorDefecto = new Date().getFullYear()) {
  const movimientos: MovimientoNuevo[] = [];
  const descartadas: string[] = [];
  for (const linea of texto.split(/\r?\n/)) {
    if (!linea.trim() || IGNORAR.test(linea)) continue;
    const m = linea.match(LINEA);
    if (!m) continue;
    const [, fecha, desc, c1, t1, c2, t2, imp1, imp2] = m;
    const cuota = c1 ?? c2;
    const total = t1 ?? t2;
    try {
      const exterior = EXTERIOR.test(desc);
      // Con dos importes, el último es la columna de dólares. En consumos del exterior manda el último.
      let monto = parsearMonto(imp1);
      let moneda: 'ARS' | 'USD' = 'ARS';
      if (exterior) {
        monto = parsearMonto(imp2 ?? imp1);
        moneda = 'USD';
      } else if (imp2) {
        const usd = parsearMonto(imp2);
        if (monto === 0 && usd !== 0) ((monto = usd), (moneda = 'USD'));
      }
      if (monto === 0) continue;
      movimientos.push({
        fecha: parsearFecha(fecha, anioPorDefecto),
        descripcion: desc.trim().replace(/\s{2,}/g, ' ').replace(/\s*\([A-Z]{3},[A-Z]{3},.*$/, ''),
        monto: Math.abs(monto),
        moneda,
        tipo: monto < 0 ? 'ingreso' : 'gasto', // en tarjeta, negativo = devolución o bonificación
        cuotaActual: cuota ? Number(cuota) : null,
        cuotasTotal: total ? Number(total) : null,
        origen,
      });
    } catch {
      descartadas.push(linea);
    }
  }

  const cierre = fechaDeCierre(texto, movimientos, anioPorDefecto);
  if (cierre) for (const mov of movimientos) mov.fecha = cierre;
  return { movimientos, descartadas, cierre };
}

function fechaDeCierre(texto: string, movs: MovimientoNuevo[], anio: number): string | null {
  const m = texto.match(CIERRE);
  if (m) {
    try {
      return parsearFecha(m[1].replace(/\s+/g, '-'), anio);
    } catch {
      /* formato raro: se usa la alternativa */
    }
  }
  // Alternativa: la fecha más reciente de los consumos que no son cuotas (las cuotas traen la fecha de compra original).
  const fechas = movs.filter((x) => !x.cuotasTotal).map((x) => x.fecha).sort();
  return fechas.at(-1) ?? null;
}

export async function parsearPDFResumen(buffer: Buffer, origen: string, anioPorDefecto?: number) {
  // Import dinámico: pdf-parse lee un archivo de prueba si se importa en el top-level de algunos bundles.
  const pdf = (await import('pdf-parse/lib/pdf-parse.js')).default as (b: Buffer) => Promise<{ text: string }>;
  const { text } = await pdf(buffer);
  return parsearTextoResumen(text, origen, anioPorDefecto);
}
