import { redondear, sumarMeses } from '../core/formato.js';

/**
 * Lleva un monto de pesos de `desde` a pesos de `hasta` (meses 'YYYY-MM') con el IPC mensual.
 * El IPC de un mes mide la suba de precios durante ese mes, así que se acumulan los meses (desde, hasta].
 * Meses sin dato (por ejemplo el actual, que INDEC publica a mitad del siguiente) se repiten con el último conocido.
 */
export function ajustarPorInflacion(monto: number, desde: string, hasta: string, serie: Map<string, number>) {
  if (desde === hasta) return { montoAjustado: monto, inflacionAcumuladaPct: 0, mesesEstimados: [] as string[] };
  const invertir = desde > hasta;
  const [a, b] = invertir ? [hasta, desde] : [desde, hasta];
  const conocidos = [...serie.keys()].sort();
  let ultimo = conocidos.length ? serie.get(conocidos[conocidos.length - 1])! : 0;
  let factor = 1;
  const estimados: string[] = [];
  for (let m = sumarMeses(a, 1); m <= b; m = sumarMeses(m, 1)) {
    const v = serie.get(m);
    if (v === undefined) estimados.push(m);
    else ultimo = v;
    factor *= 1 + (v ?? ultimo) / 100;
  }
  const montoAjustado = invertir ? monto / factor : monto * factor;
  return {
    montoAjustado: redondear(montoAjustado),
    inflacionAcumuladaPct: redondear((factor - 1) * 100, 1),
    mesesEstimados: estimados,
  };
}

/** Variación nominal vs real entre dos montos de distintos meses. */
export function variacionReal(montoA: number, mesA: string, montoB: number, mesB: string, serie: Map<string, number>) {
  const aEnPesosDeB = ajustarPorInflacion(montoA, mesA, mesB, serie);
  const nominal = montoA ? ((montoB - montoA) / montoA) * 100 : 0;
  const real = aEnPesosDeB.montoAjustado ? ((montoB - aEnPesosDeB.montoAjustado) / aEnPesosDeB.montoAjustado) * 100 : 0;
  return {
    variacionNominalPct: redondear(nominal, 1),
    variacionRealPct: redondear(real, 1),
    inflacionDelPeriodoPct: aEnPesosDeB.inflacionAcumuladaPct,
    mesesEstimados: aEnPesosDeB.mesesEstimados,
  };
}
