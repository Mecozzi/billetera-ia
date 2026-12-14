import type { DB } from '../core/db.js';
import { mesDe, sumarMeses } from '../core/formato.js';
import { FALLBACK_DOLAR_ACTUAL, FALLBACK_INFLACION } from './fallback.js';

export type TipoDolar = 'oficial' | 'blue' | 'mep' | 'tarjeta';

export interface Cotizacion {
  tipo: TipoDolar;
  compra: number;
  venta: number;
  fecha: string;
  fuente: 'api' | 'cache' | 'ejemplo';
}

/** Datos de mercado que necesita el agente. Interfaz para poder usar datos fijos en tests. */
export interface DatosMercado {
  dolarActual(tipo: TipoDolar): Promise<Cotizacion>;
  /** Cotización vigente en una fecha (o la última anterior disponible). */
  dolarEn(tipo: TipoDolar, fecha: string): Promise<Cotizacion>;
  /** Inflación mensual (IPC, % del mes) indexada por 'YYYY-MM'. */
  inflacionMensual(): Promise<{ serie: Map<string, number>; fuente: Cotizacion['fuente'] }>;
}

// Fuentes públicas y gratuitas (sin API key):
//   dolarapi.com             -> cotizaciones del día
//   api.argentinadatos.com   -> histórico de cotizaciones e inflación mensual (INDEC)
const CASA: Record<TipoDolar, string> = { oficial: 'oficial', blue: 'blue', mep: 'bolsa', tarjeta: 'tarjeta' };
const TTL_ACTUAL = 30 * 60 * 1000;
const TTL_HISTORICO = 12 * 60 * 60 * 1000;

async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
  return (await r.json()) as T;
}

export class MercadoAPI implements DatosMercado {
  constructor(private db: DB, private ahora: () => number = Date.now) {}

  private async cacheado<T>(clave: string, ttl: number, cargar: () => Promise<T>): Promise<{ valor: T; fuente: 'api' | 'cache' } | null> {
    const fila = this.db.prepare('SELECT valor, guardado_en FROM cache_externa WHERE clave = ?').get(clave) as
      | { valor: string; guardado_en: number }
      | undefined;
    if (fila && this.ahora() - fila.guardado_en < ttl) return { valor: JSON.parse(fila.valor) as T, fuente: 'cache' };
    try {
      const valor = await cargar();
      this.db
        .prepare('INSERT INTO cache_externa (clave, valor, guardado_en) VALUES (?, ?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, guardado_en = excluded.guardado_en')
        .run(clave, JSON.stringify(valor), this.ahora());
      return { valor, fuente: 'api' };
    } catch {
      // Sin conexión: mejor un dato viejo que ninguno.
      return fila ? { valor: JSON.parse(fila.valor) as T, fuente: 'cache' } : null;
    }
  }

  async dolarActual(tipo: TipoDolar): Promise<Cotizacion> {
    const r = await this.cacheado(`dolar:${tipo}`, TTL_ACTUAL, () =>
      getJSON<{ compra: number; venta: number; fechaActualizacion: string }>(`https://dolarapi.com/v1/dolares/${CASA[tipo]}`),
    );
    if (!r) return { ...FALLBACK_DOLAR_ACTUAL[tipo], tipo, fuente: 'ejemplo' };
    return { tipo, compra: r.valor.compra, venta: r.valor.venta, fecha: r.valor.fechaActualizacion.slice(0, 10), fuente: r.fuente };
  }

  async dolarEn(tipo: TipoDolar, fecha: string): Promise<Cotizacion> {
    const r = await this.cacheado(`dolar-hist:${tipo}`, TTL_HISTORICO, () =>
      getJSON<Array<{ compra: number; venta: number; fecha: string }>>(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${CASA[tipo]}`),
    );
    if (r && r.valor.length) {
      // Serie ordenada por fecha: búsqueda binaria de la última cotización <= fecha.
      const serie = r.valor;
      let lo = 0;
      let hi = serie.length - 1;
      let idx = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (serie[mid].fecha <= fecha) ((idx = mid), (lo = mid + 1));
        else hi = mid - 1;
      }
      if (idx >= 0) return { tipo, compra: serie[idx].compra, venta: serie[idx].venta, fecha: serie[idx].fecha, fuente: r.fuente };
    }
    return dolarEjemploEn(tipo, fecha);
  }

  async inflacionMensual() {
    const r = await this.cacheado('inflacion', TTL_HISTORICO, () =>
      getJSON<Array<{ fecha: string; valor: number }>>('https://api.argentinadatos.com/v1/finanzas/indices/inflacion'),
    );
    if (!r) return { serie: new Map(Object.entries(FALLBACK_INFLACION)), fuente: 'ejemplo' as const };
    return { serie: new Map(r.valor.map((p) => [mesDe(p.fecha), p.valor])), fuente: r.fuente };
  }
}

/** Sin conexión: reconstruye una cotización aproximada hacia atrás usando la inflación de ejemplo. */
export function dolarEjemploEn(tipo: TipoDolar, fecha: string): Cotizacion {
  const base = FALLBACK_DOLAR_ACTUAL[tipo];
  let factor = 1;
  for (let m = mesDe(fecha); m < mesDe(base.fecha); m = sumarMeses(m, 1)) {
    factor *= 1 + (FALLBACK_INFLACION[sumarMeses(m, 1)] ?? 2) / 100 / 1.5; // el dólar suele correr por debajo del IPC
  }
  return { tipo, compra: base.compra / factor, venta: base.venta / factor, fecha, fuente: 'ejemplo' };
}

/** Implementación fija, para tests y para la demo sin internet. */
export class MercadoFijo implements DatosMercado {
  async dolarActual(tipo: TipoDolar): Promise<Cotizacion> {
    return { ...FALLBACK_DOLAR_ACTUAL[tipo], tipo, fuente: 'ejemplo' };
  }
  async dolarEn(tipo: TipoDolar, fecha: string) {
    return dolarEjemploEn(tipo, fecha);
  }
  async inflacionMensual() {
    return { serie: new Map(Object.entries(FALLBACK_INFLACION)), fuente: 'ejemplo' as const };
  }
}
