import { mesDe, redondear, sumarMeses } from '../core/formato.js';
import type { Movimiento } from '../core/tipos.js';

export const esGastoARS = (m: Movimiento) => m.tipo === 'gasto' && m.moneda === 'ARS' && m.categoria !== 'Transferencias';

export function totalesPorMes(movs: Movimiento[]): Map<string, { gastos: number; ingresos: number }> {
  const r = new Map<string, { gastos: number; ingresos: number }>();
  for (const m of movs) {
    if (m.moneda !== 'ARS' || m.categoria === 'Transferencias') continue;
    const k = mesDe(m.fecha);
    const t = r.get(k) ?? { gastos: 0, ingresos: 0 };
    if (m.tipo === 'gasto') t.gastos += m.monto;
    else t.ingresos += m.monto;
    r.set(k, t);
  }
  return r;
}

export function agrupar(movs: Movimiento[], clave: (m: Movimiento) => string) {
  const r = new Map<string, { total: number; cantidad: number }>();
  for (const m of movs) {
    const k = clave(m);
    const t = r.get(k) ?? { total: 0, cantidad: 0 };
    t.total += m.monto;
    t.cantidad++;
    r.set(k, t);
  }
  return [...r]
    .map(([k, v]) => ({ clave: k, total: redondear(v.total), cantidad: v.cantidad }))
    .sort((a, b) => b.total - a.total);
}

export interface ResumenMes {
  mes: string;
  gastosARS: number;
  ingresosARS: number;
  balanceARS: number;
  gastosUSD: number;
  cantidadMovimientos: number;
  vsMesAnteriorPct: number | null;
  /** Si el mes está en curso, la comparación es contra los mismos días del mes anterior. */
  comparadoHastaDia: number | null;
  porCategoria: Array<{ categoria: string; total: number; pctDelTotal: number; vsMesAnteriorPct: number | null }>;
  topComercios: Array<{ comercio: string; total: number; cantidad: number }>;
}

export function resumenMes(todos: Movimiento[], mes: string, hoy?: string): ResumenMes {
  const delMes = todos.filter((m) => mesDe(m.fecha) === mes);
  // Mes en curso: comparar 12 días contra un mes entero daría caídas falsas.
  const corte = hoy && mesDe(hoy) === mes ? Number(hoy.slice(8, 10)) : null;
  const anterior = todos.filter((m) => mesDe(m.fecha) === sumarMeses(mes, -1) && (corte === null || Number(m.fecha.slice(8, 10)) <= corte));
  const gastos = delMes.filter(esGastoARS);
  const gastosAnt = anterior.filter(esGastoARS);
  const total = gastos.reduce((s, m) => s + m.monto, 0);
  const totalAnt = gastosAnt.reduce((s, m) => s + m.monto, 0);
  const ingresos = delMes.filter((m) => m.tipo === 'ingreso' && m.moneda === 'ARS' && m.categoria !== 'Transferencias').reduce((s, m) => s + m.monto, 0);
  const antPorCat = new Map(agrupar(gastosAnt, (m) => m.categoria).map((g) => [g.clave, g.total]));
  const pct = (a: number, b: number | undefined) => (b ? redondear(((a - b) / b) * 100, 1) : null);
  return {
    mes,
    gastosARS: redondear(total),
    ingresosARS: redondear(ingresos),
    balanceARS: redondear(ingresos - total),
    gastosUSD: redondear(delMes.filter((m) => m.tipo === 'gasto' && m.moneda === 'USD').reduce((s, m) => s + m.monto, 0)),
    cantidadMovimientos: delMes.length,
    vsMesAnteriorPct: pct(total, totalAnt),
    comparadoHastaDia: corte,
    porCategoria: agrupar(gastos, (m) => m.categoria).map((g) => ({
      categoria: g.clave,
      total: g.total,
      pctDelTotal: total ? redondear((g.total / total) * 100, 1) : 0,
      vsMesAnteriorPct: pct(g.total, antPorCat.get(g.clave)),
    })),
    topComercios: agrupar(gastos, (m) => m.comercio)
      .slice(0, 8)
      .map((g) => ({ comercio: g.clave, total: g.total, cantidad: g.cantidad })),
  };
}

/** Promedio mensual de gasto (ARS) de una categoría o conjunto de comercios en los N meses anteriores a `mes`. */
export function promedioMensual(todos: Movimiento[], mes: string, n: number, filtro: (m: Movimiento) => boolean): number {
  let suma = 0;
  for (let i = 1; i <= n; i++) {
    const k = sumarMeses(mes, -i);
    suma += todos.filter((m) => mesDe(m.fecha) === k && esGastoARS(m) && filtro(m)).reduce((s, m) => s + m.monto, 0);
  }
  return redondear(suma / n);
}
