import type { DB } from '../core/db.js';
import { mesDe, redondear, sumarMeses } from '../core/formato.js';
import type { Movimiento } from '../core/tipos.js';
import { esGastoARS, totalesPorMes } from './resumen.js';

export function definirPresupuesto(db: DB, categoria: string, monto: number) {
  db.prepare('INSERT INTO presupuestos (categoria, monto_mensual) VALUES (?, ?) ON CONFLICT(categoria) DO UPDATE SET monto_mensual = excluded.monto_mensual').run(
    categoria,
    monto,
  );
}

export function estadoPresupuestos(db: DB, todos: Movimiento[], hoy: string) {
  const mes = mesDe(hoy);
  const dia = Number(hoy.slice(8, 10));
  const diasMes = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
  const presupuestos = db.prepare('SELECT categoria, monto_mensual FROM presupuestos ORDER BY categoria').all() as Array<{
    categoria: string;
    monto_mensual: number;
  }>;
  return presupuestos.map((p) => {
    const gastado = todos
      .filter((m) => mesDe(m.fecha) === mes && esGastoARS(m) && m.categoria.toLowerCase() === p.categoria.toLowerCase())
      .reduce((s, m) => s + m.monto, 0);
    const usadoPct = (gastado / p.monto_mensual) * 100;
    const esperadoPct = (dia / diasMes) * 100;
    return {
      categoria: p.categoria,
      presupuesto: p.monto_mensual,
      gastado: redondear(gastado),
      disponible: redondear(p.monto_mensual - gastado),
      usadoPct: redondear(usadoPct, 1),
      // "vas rápido" si gastaste más proporción del presupuesto que la proporción del mes transcurrida
      estado: usadoPct >= 100 ? 'excedido' : usadoPct > esperadoPct + 15 ? 'vas_rapido' : 'en_linea',
      disponiblePorDia: redondear(Math.max(0, p.monto_mensual - gastado) / Math.max(1, diasMes - dia + 1)),
    };
  });
}

export function definirMeta(db: DB, nombre: string, objetivoUsd: number, fechaObjetivo: string, ahorradoUsd = 0) {
  db.prepare(`INSERT INTO metas (nombre, objetivo_usd, fecha_objetivo, ahorrado_usd) VALUES (?, ?, ?, ?)
    ON CONFLICT(nombre) DO UPDATE SET objetivo_usd = excluded.objetivo_usd, fecha_objetivo = excluded.fecha_objetivo, ahorrado_usd = excluded.ahorrado_usd`).run(
    nombre,
    objetivoUsd,
    fechaObjetivo,
    ahorradoUsd,
  );
}

/** ¿Llego a la meta? Compara el ahorro mensual necesario con lo que efectivamente sobra cada mes (ingresos - gastos). */
export function estadoMetas(db: DB, todos: Movimiento[], hoy: string, dolarMep: number) {
  const metas = db.prepare('SELECT * FROM metas ORDER BY fecha_objetivo').all() as Array<{
    nombre: string;
    objetivo_usd: number;
    ahorrado_usd: number;
    fecha_objetivo: string;
  }>;
  const totales = totalesPorMes(todos);
  const mes = mesDe(hoy);
  const ultimos = [1, 2, 3].map((i) => totales.get(sumarMeses(mes, -i))).filter((t): t is { gastos: number; ingresos: number } => !!t);
  const ahorroMensualARS = ultimos.length ? ultimos.reduce((s, t) => s + t.ingresos - t.gastos, 0) / ultimos.length : 0;
  const ahorroMensualUSD = ahorroMensualARS / dolarMep;
  return metas.map((m) => {
    let meses = 0;
    for (let x = mes; x < mesDe(m.fecha_objetivo); x = sumarMeses(x, 1)) meses++;
    meses = Math.max(1, meses);
    const falta = Math.max(0, m.objetivo_usd - m.ahorrado_usd);
    const necesarioUSD = falta / meses;
    return {
      meta: m.nombre,
      objetivoUsd: m.objetivo_usd,
      ahorradoUsd: m.ahorrado_usd,
      faltaUsd: redondear(falta),
      fechaObjetivo: m.fecha_objetivo,
      mesesRestantes: meses,
      ahorroNecesarioPorMesUsd: redondear(necesarioUSD),
      ahorroNecesarioPorMesARS: redondear(necesarioUSD * dolarMep),
      ahorroPromedioRealPorMesUsd: redondear(ahorroMensualUSD),
      llega: ahorroMensualUSD >= necesarioUSD,
    };
  });
}

/** "¿Cuánto ahorro si…?" sobre el promedio de los últimos 3 meses. */
export function simularAhorro(todos: Movimiento[], hoy: string, filtro: (m: Movimiento) => boolean, reduccionPct: number) {
  const mes = mesDe(hoy);
  const meses = [1, 2, 3].map((i) => sumarMeses(mes, -i));
  const base = meses.map((k) => todos.filter((m) => mesDe(m.fecha) === k && esGastoARS(m) && filtro(m)).reduce((s, m) => s + m.monto, 0));
  const promedio = base.reduce((a, b) => a + b, 0) / meses.length;
  const ahorroMensual = (promedio * reduccionPct) / 100;
  return {
    mesesConsiderados: meses,
    gastoPromedioMensual: redondear(promedio),
    reduccionPct,
    ahorroMensual: redondear(ahorroMensual),
    ahorroAnual: redondear(ahorroMensual * 12),
  };
}
