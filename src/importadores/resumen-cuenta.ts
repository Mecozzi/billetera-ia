import { parsearFecha, parsearMonto } from '../core/formato.js';
import type { MovimientoNuevo } from '../core/tipos.js';

// Resumen de cuenta (caja de ahorro, cuenta corriente o billetera virtual con CVU), tal como
// sale del extractor de texto de PDF: fecha, descripción en una o más líneas, y después
// "ID de operación $ valor $ saldo" (a veces todo pegado).
const MOVIMIENTO =
  /(\d{2}[-/]\d{2}[-/]\d{4})\s+([\s\S]*?)\s*(\d{6,})?\s*\$\s?(-?[\d.]*\d,\d{2})\s*\$\s?(-?[\d.]*\d,\d{2})/g;

export function esResumenDeCuenta(texto: string): boolean {
  return /Saldo inicial/i.test(texto) && /Saldo final/i.test(texto) && /(ID de la\s*operaci[oó]n|Saldo\s*$)/im.test(texto);
}

export interface ResultadoCuenta {
  movimientos: MovimientoNuevo[];
  saldoInicial: number | null;
  saldoFinal: number | null;
  /** Movimientos donde saldo anterior + valor no da el saldo informado (indicaría una línea mal leída). */
  inconsistencias: number;
}

export function parsearTextoCuenta(texto: string, origen: string): ResultadoCuenta {
  const saldoInicial = buscarMonto(texto, /Saldo inicial:?\s*\$?\s*(-?[\d.]*\d,\d{2})/i);
  const saldoFinal = buscarMonto(texto, /Saldo final:?\s*\$?\s*(-?[\d.]*\d,\d{2})/i);
  const movimientos: MovimientoNuevo[] = [];
  let saldoPrevio = saldoInicial;
  let inconsistencias = 0;

  // Pies y encabezados de página que el extractor intercala entre movimientos.
  const limpio = texto
    .replace(/Fecha de (generaci[oó]n|emisi[oó]n):?\s*\d{2}[-/]\d{2}[-/]\d{4}/gi, ' ')
    .replace(/Fecha\s*Descripci[oó]n[\s\S]*?Valor\s*Saldo/gi, ' ');
  for (const m of limpio.matchAll(MOVIMIENTO)) {
    let [, fecha, desc] = m;
    const [, , , , valorTxt, saldoTxt] = m;
    // Si quedó otra fecha adentro (texto de pie de página antes del movimiento real), manda la última.
    const otra = [...desc.matchAll(/(\d{2}[-/]\d{2}[-/]\d{4})\s+/g)].at(-1);
    if (otra) ((fecha = otra[1]), (desc = desc.slice(otra.index! + otra[0].length)));
    const descripcion = desc
      .replace(/\d+\/\d+\s*$/m, '') // número de página que quedó en el medio
      .replace(/Fecha\s*Descripci[oó]n[\s\S]*?Valor\s*Saldo/gi, '') // encabezado de página
      .replace(/\s+/g, ' ')
      .trim();
    const valor = parsearMonto(valorTxt);
    const saldo = parsearMonto(saldoTxt);
    if (saldoPrevio !== null && Math.abs(saldoPrevio + valor - saldo) > 0.01) inconsistencias++;
    saldoPrevio = saldo;
    if (valor === 0 || !descripcion) continue;
    movimientos.push({
      fecha: parsearFecha(fecha),
      descripcion,
      monto: Math.abs(valor),
      moneda: 'ARS',
      tipo: valor < 0 ? 'gasto' : 'ingreso',
      origen,
    });
  }
  return { movimientos, saldoInicial, saldoFinal, inconsistencias };
}

function buscarMonto(texto: string, re: RegExp): number | null {
  const m = texto.match(re);
  return m ? parsearMonto(m[1]) : null;
}
