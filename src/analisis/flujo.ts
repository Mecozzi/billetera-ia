import { mesDe, redondear, sumarMeses } from '../core/formato.js';
import type { Movimiento } from '../core/tipos.js';
import { analizarCuotas } from './cuotas.js';
import { esGastoARS } from './resumen.js';
import { detectarSuscripciones } from './suscripciones.js';

export interface MesProyectado {
  mes: string;
  ingresos: number;
  cuotas: number;
  suscripcionesYServicios: number;
  variable: number;
  totalGastos: number;
  ahorro: number;
  ahorroUSD: number | null;
  detalleCuotas: Array<{ comercio: string; monto: number; cuota: string }>;
}

export interface Proyeccion {
  meses: MesProyectado[];
  supuestos: {
    inflacionMensualPct: number;
    ingresoMensualBase: number;
    variableMensualBase: number;
    dolar: number | null;
    mesesDeHistoria: number;
  };
  /** Cuotas que terminan en el período: cuánta plata se libera y desde cuándo. */
  alivios: Array<{ comercio: string; ultimaCuota: string; liberaPorMes: number; desde: string }>;
  mesMasPesado: string | null;
}

/**
 * Flujo de caja de los próximos meses. Cada componente se proyecta con el método que le corresponde:
 * - cuotas: exactas (se conocen las cuotas que faltan),
 * - suscripciones y servicios: monto actual ajustado por la inflación esperada,
 * - gasto variable e ingresos: promedio de los últimos 3 meses cerrados, ajustado por inflación esperada.
 * La inflación esperada es el promedio de los últimos 3 IPC conocidos (supuesto explícito y simple).
 */
export function proyectarFlujo(todos: Movimiento[], hoy: string, cantidad: number, ipc: Map<string, number>, dolar: number | null): Proyeccion {
  const mesActual = mesDe(hoy);
  const cerrados = [1, 2, 3].map((i) => sumarMeses(mesActual, -i)).filter((m) => todos.some((x) => mesDe(x.fecha) === m));
  const n = Math.max(1, cerrados.length);

  const subs = detectarSuscripciones(todos, hoy).filter((s) => s.activa && s.moneda === 'ARS');
  const fijos = new Set(subs.map((s) => s.comercio));
  const esVariable = (m: Movimiento) => esGastoARS(m) && !fijos.has(m.comercio) && !((m.cuotasTotal ?? 0) > 1);

  const enMes = (mes: string) => todos.filter((m) => mesDe(m.fecha) === mes);
  const ingresoBase = cerrados.reduce((s, mes) => s + enMes(mes).filter((m) => m.tipo === 'ingreso' && m.moneda === 'ARS' && m.categoria !== 'Transferencias').reduce((a, m) => a + m.monto, 0), 0) / n;
  const variableBase = cerrados.reduce((s, mes) => s + enMes(mes).filter(esVariable).reduce((a, m) => a + m.monto, 0), 0) / n;
  // Las bases son promedios de meses pasados: se llevan a "pesos de hoy" antes de proyectar hacia adelante.
  const mesMedio = cerrados[Math.floor(cerrados.length / 2)] ?? mesActual;

  const ultimosIPC = [...ipc.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-3).map(([, v]) => v);
  const inflEsperada = ultimosIPC.length ? ultimosIPC.reduce((a, b) => a + b, 0) / ultimosIPC.length : 0;
  const factorHastaHoy = Math.pow(1 + inflEsperada / 100, Math.max(0, mesesEntre(mesMedio, mesActual)));

  const cuotas = analizarCuotas(todos, mesActual);
  const meses: MesProyectado[] = [];
  for (let i = 1; i <= cantidad; i++) {
    const mes = sumarMeses(mesActual, i);
    const f = Math.pow(1 + inflEsperada / 100, i);
    const detalleCuotas = cuotas.planes
      .filter((p) => p.moneda === 'ARS' && mes > p.ultimaVistaMes && mes <= p.ultimaCuotaMes)
      // número de cuota: la que cierra en ultimaCuotaMes es la última; se cuenta hacia atrás desde ahí
      .map((p) => ({ comercio: p.comercio, monto: p.montoCuota, cuota: `${p.cuotasTotal - mesesEntre(mes, p.ultimaCuotaMes)}/${p.cuotasTotal}` }));
    const cuotasMes = detalleCuotas.reduce((s, c) => s + c.monto, 0);
    const subsMes = subs.reduce((s, x) => s + x.montoActual, 0) * f;
    const variable = variableBase * factorHastaHoy * f;
    const ingresos = ingresoBase * factorHastaHoy * f;
    const totalGastos = cuotasMes + subsMes + variable;
    meses.push({
      mes,
      ingresos: redondear(ingresos),
      cuotas: redondear(cuotasMes),
      suscripcionesYServicios: redondear(subsMes),
      variable: redondear(variable),
      totalGastos: redondear(totalGastos),
      ahorro: redondear(ingresos - totalGastos),
      ahorroUSD: dolar ? redondear((ingresos - totalGastos) / (dolar * f), 2) : null,
      detalleCuotas,
    });
  }

  // Alivios del próximo año, aunque caigan después del horizonte proyectado: es info útil para planificar.
  const horizonteAlivios = sumarMeses(mesActual, 12);
  const alivios = cuotas.planes
    .filter((p) => p.moneda === 'ARS' && p.ultimaCuotaMes < horizonteAlivios)
    .map((p) => ({ comercio: p.comercio, ultimaCuota: p.ultimaCuotaMes, liberaPorMes: p.montoCuota, desde: sumarMeses(p.ultimaCuotaMes, 1) }))
    .sort((a, b) => a.desde.localeCompare(b.desde));
  const masPesado = meses.length ? meses.reduce((a, b) => (b.totalGastos > a.totalGastos ? b : a)).mes : null;

  return {
    meses,
    supuestos: {
      inflacionMensualPct: redondear(inflEsperada, 1),
      ingresoMensualBase: redondear(ingresoBase),
      variableMensualBase: redondear(variableBase),
      dolar,
      mesesDeHistoria: cerrados.length,
    },
    alivios,
    mesMasPesado: masPesado,
  };
}

function mesesEntre(a: string, b: string): number {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}
