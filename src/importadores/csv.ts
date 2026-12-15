import Papa from 'papaparse';
import { parsearFecha, parsearMonto } from '../core/formato.js';
import { CATEGORIAS, type Categoria, type MovimientoNuevo } from '../core/tipos.js';

const COLS = {
  fecha: /^(fecha|date|fecha (de )?(operaci[oó]n|movimiento|compra))$/i,
  descripcion: /^(descripci[oó]n|concepto|detalle|comercio|description|movimiento|referencia)$/i,
  monto: /^(monto|importe|amount|valor|importe en pesos|pesos)$/i,
  debito: /^(d[eé]bito|debe|egreso|cargo)s?$/i,
  credito: /^(cr[eé]dito|haber|ingreso|abono)s?$/i,
  moneda: /^(moneda|currency)$/i,
  cuotas: /^(cuotas?|cuota)$/i,
  categoria: /^(categor[ií]a|category)$/i,
};

export interface ErrorFila {
  fila: number;
  error: string;
}

/**
 * CSV de cualquier banco o billetera: detecta columnas por nombre, separador (`,` o `;`)
 * y formato de números argentino. Negativos o columna "débito" => gasto.
 */
export function parsearCSV(contenido: string, origen: string): { movimientos: MovimientoNuevo[]; errores: ErrorFila[] } {
  const r = Papa.parse<Record<string, string>>(contenido.replace(/^﻿/, ''), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });
  const headers = r.meta.fields ?? [];
  const col = (re: RegExp) => headers.find((h) => re.test(h));
  const cFecha = col(COLS.fecha);
  const cDesc = col(COLS.descripcion);
  const cMonto = col(COLS.monto);
  const cDeb = col(COLS.debito);
  const cCred = col(COLS.credito);
  const cMoneda = col(COLS.moneda);
  const cCuotas = col(COLS.cuotas);
  const cCategoria = col(COLS.categoria);
  const categoriaDe = (v: string | undefined): Categoria | undefined =>
    CATEGORIAS.find((c) => c.toLowerCase() === v?.trim().toLowerCase());
  if (!cFecha || !cDesc || (!cMonto && !cDeb && !cCred)) {
    throw new Error(`No reconozco las columnas del CSV (${headers.join(', ')}). Necesito fecha, descripción y monto (o débito/crédito).`);
  }

  const movimientos: MovimientoNuevo[] = [];
  const errores: ErrorFila[] = [];
  r.data.forEach((fila, i) => {
    try {
      let monto: number;
      if (cMonto && fila[cMonto]?.trim()) {
        monto = parsearMonto(fila[cMonto]);
      } else {
        const deb = cDeb && fila[cDeb]?.trim() ? Math.abs(parsearMonto(fila[cDeb])) : 0;
        const cred = cCred && fila[cCred]?.trim() ? Math.abs(parsearMonto(fila[cCred])) : 0;
        monto = cred - deb;
      }
      if (monto === 0) return;
      const cuotas = cCuotas ? fila[cCuotas]?.match(/(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/) : null;
      const moneda = cMoneda && /usd|u\$s|d[oó]lar/i.test(fila[cMoneda] ?? '') ? 'USD' : 'ARS';
      movimientos.push({
        fecha: parsearFecha(fila[cFecha]),
        descripcion: fila[cDesc].trim(),
        monto: Math.abs(monto),
        moneda,
        tipo: monto < 0 ? 'gasto' : 'ingreso',
        cuotaActual: cuotas ? Number(cuotas[1]) : null,
        cuotasTotal: cuotas ? Number(cuotas[2]) : null,
        origen,
        ...(cCategoria && categoriaDe(fila[cCategoria]) ? { categoria: categoriaDe(fila[cCategoria]) } : {}),
      });
    } catch (e) {
      errores.push({ fila: i + 2, error: (e as Error).message });
    }
  });
  return { movimientos, errores };
}
