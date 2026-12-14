import { diasDelMes, mesDe, redondear, sumarMeses } from '../core/formato.js';
import type { Movimiento } from '../core/tipos.js';
import { analizarCuotas } from './cuotas.js';
import { esGastoARS } from './resumen.js';
import { detectarSuscripciones } from './suscripciones.js';

/**
 * Proyección del cierre del mes en curso, explicable en una frase:
 *   lo gastado hasta hoy
 * + lo que SOLÉS gastar en lo variable desde este día hasta fin de mes (promedio de los 3 meses anteriores)
 * + suscripciones y cuotas que todavía no se cobraron.
 * Es más estable que extrapolar el ritmo diario, porque muchos gastos se concentran a principio de mes.
 */
export function proyectarMes(todos: Movimiento[], hoy: string) {
  const mes = mesDe(hoy);
  const dia = Number(hoy.slice(8, 10));
  const totalDias = diasDelMes(mes);
  const gastos = todos.filter(esGastoARS);
  const subs = detectarSuscripciones(todos, hoy).filter((s) => s.activa && s.moneda === 'ARS');
  const comerciosFijos = new Set(subs.map((s) => s.comercio));
  const esFijo = (m: Movimiento) => (m.cuotasTotal ?? 0) > 1 || comerciosFijos.has(m.comercio);
  const diaDe = (m: Movimiento) => Number(m.fecha.slice(8, 10));

  const delMes = gastos.filter((m) => mesDe(m.fecha) === mes && m.fecha <= hoy);
  const gastado = delMes.reduce((s, m) => s + m.monto, 0);
  const variable = delMes.filter((m) => !esFijo(m)).reduce((s, m) => s + m.monto, 0);

  const previos = [1, 2, 3].map((i) => gastos.filter((m) => mesDe(m.fecha) === sumarMeses(mes, -i))).filter((l) => l.length > 0);
  const prom = (f: (l: Movimiento[]) => number) => (previos.length ? previos.reduce((s, l) => s + f(l), 0) / previos.length : 0);
  const variableRestanteHabitual = prom((l) => l.filter((m) => !esFijo(m) && diaDe(m) > dia).reduce((s, m) => s + m.monto, 0));
  const variableALaMismaAltura = prom((l) => l.filter((m) => !esFijo(m) && diaDe(m) <= dia).reduce((s, m) => s + m.monto, 0));
  const promedioMensual = prom((l) => l.reduce((s, m) => s + m.monto, 0));

  const subsPendientes = subs.filter((s) => mesDe(s.proximoCobroEstimado) === mes && s.proximoCobroEstimado > hoy);
  const cuotasPendientes = analizarCuotas(todos, mes).planes.filter(
    (p) => p.moneda === 'ARS' && p.ultimaVistaMes < mes && p.ultimaCuotaMes >= mes,
  );

  const fijosPendientes = subsPendientes.reduce((s, x) => s + x.montoActual, 0) + cuotasPendientes.reduce((s, p) => s + p.montoCuota, 0);
  const proyectado = gastado + variableRestanteHabitual + fijosPendientes;

  return {
    mes,
    diaDelMes: dia,
    diasDelMes: totalDias,
    gastadoHastaHoy: redondear(gastado),
    variableHastaHoy: redondear(variable),
    variableHabitualALaMismaAltura: redondear(variableALaMismaAltura),
    ritmoVsHabitualPct: variableALaMismaAltura ? redondear(((variable - variableALaMismaAltura) / variableALaMismaAltura) * 100, 1) : null,
    variableEsperadoRestoDelMes: redondear(variableRestanteHabitual),
    suscripcionesPendientes: subsPendientes.map((s) => ({ comercio: s.comercio, monto: s.montoActual, fecha: s.proximoCobroEstimado })),
    cuotasPendientes: cuotasPendientes.map((p) => ({ comercio: p.comercio, monto: p.montoCuota, cuota: `${p.cuotaActual + 1}/${p.cuotasTotal}` })),
    proyeccionCierre: redondear(proyectado),
    promedioUltimos3Meses: redondear(promedioMensual),
    vsPromedioPct: promedioMensual ? redondear(((proyectado - promedioMensual) / promedioMensual) * 100, 1) : null,
  };
}
