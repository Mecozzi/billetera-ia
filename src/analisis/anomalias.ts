import { mesDe, pesos, redondear } from '../core/formato.js';

const fecha = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`;
const veces = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 });
import type { Movimiento } from '../core/tipos.js';
import { esGastoARS, promedioMensual } from './resumen.js';

export interface Anomalia {
  tipo: 'gasto_inusual' | 'posible_duplicado' | 'categoria_disparada';
  detalle: string;
  movimientoIds: number[];
  monto: number;
}

const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Tres señales, todas explicables (sin caja negra):
 * - gasto muy por encima de lo habitual en su categoría (mediana + MAD, robusto a outliers),
 * - posible cobro duplicado (mismo comercio y monto en ≤3 días, sin cuotas),
 * - categoría que se dispara contra el promedio de los 3 meses anteriores.
 */
export function detectarAnomalias(todos: Movimiento[], mes: string): Anomalia[] {
  const res: Anomalia[] = [];
  const gastos = todos.filter(esGastoARS);
  const delMes = gastos.filter((m) => mesDe(m.fecha) === mes);

  const porCat = new Map<string, number[]>();
  for (const g of gastos.filter((m) => mesDe(m.fecha) < mes)) porCat.set(g.categoria, [...(porCat.get(g.categoria) ?? []), g.monto]);
  const porComercio = new Map<string, number[]>();
  for (const g of gastos.filter((m) => mesDe(m.fecha) < mes)) porComercio.set(g.comercio, [...(porComercio.get(g.comercio) ?? []), g.monto]);
  for (const m of delMes) {
    const hist = porCat.get(m.categoria) ?? [];
    if (hist.length < 6 || (m.cuotasTotal ?? 0) > 1) continue;
    const propio = porComercio.get(m.comercio) ?? [];
    if (propio.length >= 3 && m.monto <= Math.max(...propio) * 1.5) continue; // es lo de siempre en ese comercio
    const med = mediana(hist);
    const mad = mediana(hist.map((x) => Math.abs(x - med))) * 1.4826 || med * 0.1;
    if (m.monto > med + 4 * mad && m.monto > 2.5 * med) {
      res.push({
        tipo: 'gasto_inusual',
        detalle: `${m.comercio} por ${pesos(m.monto)} el ${fecha(m.fecha)}: ${veces(m.monto / med)} veces tu gasto típico en ${m.categoria} (${pesos(med)}).`,
        movimientoIds: [m.id],
        monto: m.monto,
      });
    }
  }

  const ordenados = [...delMes].filter((m) => !m.cuotasTotal).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const usados = new Set<number>();
  for (let i = 0; i < ordenados.length; i++) {
    for (let j = i + 1; j < ordenados.length; j++) {
      const a = ordenados[i];
      const b = ordenados[j];
      if ((Date.parse(b.fecha) - Date.parse(a.fecha)) / 86_400_000 > 3) break;
      if (usados.has(b.id) || a.comercio !== b.comercio || Math.abs(a.monto - b.monto) > 0.005 * a.monto) continue;
      if (a.categoria === 'Transporte' || a.categoria === 'Supermercado') continue; // repetir viaje o compra es normal
      usados.add(b.id);
      res.push({
        tipo: 'posible_duplicado',
        detalle: `${a.comercio} te cobró ${pesos(a.monto)} dos veces (${fecha(a.fecha)} y ${fecha(b.fecha)}). Revisá si es un doble cobro.`,
        movimientoIds: [a.id, b.id],
        monto: b.monto,
      });
    }
  }

  const cats = new Set(delMes.map((m) => m.categoria));
  for (const c of cats) {
    const actual = delMes.filter((m) => m.categoria === c).reduce((s, m) => s + m.monto, 0);
    const prom = promedioMensual(todos, mes, 3, (m) => m.categoria === c);
    if (prom > 0 && actual > prom * 1.4 && actual - prom > 20_000) {
      res.push({
        tipo: 'categoria_disparada',
        detalle: `En ${c} llevás ${pesos(actual)}, un ${redondear(((actual - prom) / prom) * 100, 0)}% más que tu promedio de los últimos 3 meses (${pesos(prom)}).`,
        movimientoIds: [],
        monto: redondear(actual - prom),
      });
    }
  }
  return res.sort((a, b) => b.monto - a.monto);
}
