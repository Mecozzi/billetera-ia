import type { ClienteIA } from '../agente/cliente.js';
import { categorizarPendientes, type ResultadoCategorizacion } from '../core/categorizador.js';
import { insertarMovimientos, type DB } from '../core/db.js';
import type { MovimientoNuevo } from '../core/tipos.js';
import { parsearCSV } from './csv.js';
import { parsearTextoResumen } from './resumen-tarjeta.js';
import { esResumenDeCuenta, parsearTextoCuenta } from './resumen-cuenta.js';

export interface ResultadoImportacion {
  archivo: string;
  leidos: number;
  insertados: number;
  duplicados: number;
  errores: string[];
  categorizacion: ResultadoCategorizacion;
}

export async function importarArchivo(db: DB, ia: ClienteIA | null, nombre: string, contenido: Buffer): Promise<ResultadoImportacion> {
  let movimientos: MovimientoNuevo[];
  let errores: string[] = [];
  validarArchivo(nombre, contenido);
  if (/\.pdf$/i.test(nombre)) {
    const pdf = (await import('pdf-parse/lib/pdf-parse.js')).default;
    const { text } = await pdf(contenido);
    if (esResumenDeCuenta(text)) {
      const r = parsearTextoCuenta(text, nombre);
      movimientos = r.movimientos;
      // El saldo de cada línea permite verificar que no se haya leído mal ningún movimiento.
      if (r.inconsistencias) errores.push(`${r.inconsistencias} movimientos no cierran con el saldo informado: revisá el resumen.`);
    } else {
      const r = parsearTextoResumen(text, nombre);
      movimientos = r.movimientos;
      errores = r.descartadas.map((l) => `Línea no interpretada: ${l.trim()}`);
    }
  } else if (/\.(csv|txt)$/i.test(nombre)) {
    const r = parsearCSV(contenido.toString('utf8'), nombre);
    movimientos = r.movimientos;
    errores = r.errores.map((e) => `Fila ${e.fila}: ${e.error}`);
  } else {
    throw new Error('Formato no soportado: subí un CSV o el PDF del resumen de la tarjeta.');
  }
  return guardarYCategorizar(db, ia, nombre, movimientos, errores);
}

export async function guardarYCategorizar(
  db: DB,
  ia: ClienteIA | null,
  nombre: string,
  movimientos: MovimientoNuevo[],
  errores: string[] = [],
): Promise<ResultadoImportacion> {
  const ins = insertarMovimientos(db, movimientos);
  const categorizacion = await categorizarPendientes(db, ia);
  return { archivo: nombre, leidos: movimientos.length, insertados: ins.insertados, duplicados: ins.duplicados, errores, categorizacion };
}

/** No confiar en la extensión: se verifica el contenido real del archivo antes de procesarlo. */
export function validarArchivo(nombre: string, contenido: Buffer) {
  if (contenido.length === 0) throw new Error('El archivo está vacío.');
  if (contenido.length > 10 * 1024 * 1024) throw new Error('Archivo demasiado grande (máx. 10 MB).');
  if (/\.pdf$/i.test(nombre)) {
    if (contenido.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('El archivo no es un PDF válido.');
    return;
  }
  if (contenido.includes(0)) throw new Error('El archivo no es un CSV de texto.');
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(contenido);
  } catch {
    throw new Error('El CSV no está en UTF-8. Exportalo de nuevo desde el banco o guardalo como "CSV UTF-8".');
  }
}
