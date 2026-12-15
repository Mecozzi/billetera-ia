import { describe, expect, it } from 'vitest';
import { listarMovimientos } from '../src/core/db.js';
import { detectarSuscripciones } from '../src/analisis/suscripciones.js';
import { analizarCuotas } from '../src/analisis/cuotas.js';
import { detectarAnomalias } from '../src/analisis/anomalias.js';
import { proyectarMes } from '../src/analisis/proyeccion.js';
import { ajustarPorInflacion, variacionReal } from '../src/analisis/inflacion.js';
import { resumenMes } from '../src/analisis/resumen.js';
import { appConDatos, HOY } from './helpers.js';

const app = await appConDatos();
const movs = listarMovimientos(app.db);

describe('suscripciones', () => {
  const subs = detectarSuscripciones(movs, HOY);
  const de = (c: string) => subs.find((s) => s.comercio === c);

  it('detecta el aumento de Netflix y cuándo fue', () => {
    expect(de('Netflix')).toMatchObject({ tipo: 'suscripcion', montoActual: 14999, montoAnterior: 11999, ultimoAumentoPct: 25, fechaUltimoAumento: '2026-10-05', activa: true });
  });
  it('marca como inactiva la que se dejó de pagar', () => expect(de('Disney+')?.activa).toBe(false));
  it('incluye suscripciones en dólares', () => expect(de('Claude')).toMatchObject({ moneda: 'USD', montoActual: 20 }));
  it('distingue servicios de monto variable', () => expect(de('Edenor')?.tipo).toBe('servicio'));
  it('no confunde un hábito mensual con una suscripción', () => {
    expect(de('La Panera Rosa')).toBeUndefined();
    expect(de('Coto')).toBeUndefined();
  });
});

describe('cuotas', () => {
  const r = analizarCuotas(movs, '2026-12');
  it('calcula cuotas restantes y saldo', () => {
    expect(r.planes.find((p) => p.comercio === 'Frávega')).toMatchObject({ cuotaActual: 5, cuotasRestantes: 7, saldoPendiente: 437_500, ultimaCuotaMes: '2027-07' });
  });
  it('proyecta el compromiso de los meses que vienen', () => {
    // Diciembre: solo falta la cuota de Aerolíneas (la de Frávega ya vino en el resumen)
    expect(r.compromisoPorMes[0]).toEqual({ mes: '2026-12', total: 85_000 });
    expect(r.compromisoPorMes[1]).toEqual({ mes: '2027-01', total: 147_500 });
    expect(r.compromisoPorMes.at(-1)).toEqual({ mes: '2027-07', total: 62_500 });
  });
});

describe('anomalías', () => {
  const a = detectarAnomalias(movs, '2026-12');
  it('detecta el pedido gigante, el doble cobro y la categoría disparada', () => {
    expect(a.map((x) => x.tipo).sort()).toEqual(['categoria_disparada', 'gasto_inusual', 'posible_duplicado']);
    expect(a.find((x) => x.tipo === 'posible_duplicado')?.detalle).toMatch(/Personal/);
  });
  it('no marca un aumento de suscripción como gasto inusual', () => expect(a.some((x) => /Netflix/.test(x.detalle))).toBe(false));
});

describe('proyección del mes', () => {
  const p = proyectarMes(movs, HOY);
  it('suma lo gastado + lo variable habitual + fijos pendientes', () => {
    const pendientes = p.suscripcionesPendientes.reduce((s, x) => s + x.monto, 0) + p.cuotasPendientes.reduce((s, x) => s + x.monto, 0);
    expect(p.proyeccionCierre).toBeCloseTo(p.gastadoHastaHoy + p.variableEsperadoRestoDelMes + pendientes, 0);
    expect(p.cuotasPendientes).toEqual([{ comercio: 'Aerolíneas Argentinas', monto: 85_000, cuota: '2/6' }]);
    expect(p.ritmoVsHabitualPct).toBeGreaterThan(0);
  });
});

describe('inflación', () => {
  const serie = new Map([['2026-02', 2], ['2026-03', 3]]);
  it('acumula de forma compuesta', () => {
    expect(ajustarPorInflacion(1000, '2026-01', '2026-03', serie)).toMatchObject({ montoAjustado: 1050.6, inflacionAcumuladaPct: 5.1 });
  });
  it('estima los meses sin dato con el último conocido', () => {
    expect(ajustarPorInflacion(1000, '2026-03', '2026-04', serie).mesesEstimados).toEqual(['2026-04']);
  });
  it('separa variación nominal de real', () => {
    const v = variacionReal(1000, '2026-01', 1100, '2026-03', serie);
    expect(v.variacionNominalPct).toBe(10);
    expect(v.variacionRealPct).toBeCloseTo(4.7, 1);
  });
});

describe('resumen', () => {
  it('en el mes en curso compara contra los mismos días del mes anterior', () => {
    const r = resumenMes(movs, '2026-12', HOY);
    expect(r.comparadoHastaDia).toBe(12);
    expect(r.porCategoria.find((c) => c.categoria === 'Supermercado')!.vsMesAnteriorPct).toBeGreaterThan(-15);
  });
  it('excluye ingresos y dólares del gasto en pesos', () => {
    const r = resumenMes(movs, '2026-11');
    expect(r.gastosUSD).toBe(20);
    expect(r.ingresosARS).toBeGreaterThan(r.gastosARS);
    expect(r.porCategoria.reduce((s, c) => s + c.total, 0)).toBeCloseTo(r.gastosARS, 0);
  });
});

import { proyectarFlujo } from '../src/analisis/flujo.js';

describe('proyección de los próximos meses', () => {
  const ipc = new Map([['2026-09', 2], ['2026-10', 2], ['2026-11', 2]]);
  const p = proyectarFlujo(movs, HOY, 6, ipc, 1500);

  it('proyecta las cuotas exactas con su número de cuota', () => {
    expect(p.meses[0]).toMatchObject({ mes: '2027-01', cuotas: 147_500 });
    expect(p.meses[0].detalleCuotas).toEqual([
      { comercio: 'Frávega', monto: 62_500, cuota: '6/12' },
      { comercio: 'Aerolíneas Argentinas', monto: 85_000, cuota: '3/6' },
    ]);
    expect(p.meses[3].detalleCuotas.find((c) => c.comercio === 'Aerolíneas Argentinas')?.cuota).toBe('6/6');
    expect(p.meses[4].cuotas).toBe(62_500);
  });

  it('avisa cuándo termina cada plan y cuánto libera', () => {
    expect(p.alivios).toEqual([
      { comercio: 'Aerolíneas Argentinas', ultimaCuota: '2027-04', liberaPorMes: 85_000, desde: '2027-05' },
      { comercio: 'Frávega', ultimaCuota: '2027-07', liberaPorMes: 62_500, desde: '2027-08' },
    ]);
  });

  it('ajusta lo que no es cuota por la inflación esperada y cierra la cuenta', () => {
    expect(p.supuestos.inflacionMensualPct).toBe(2);
    expect(p.meses[1].variable / p.meses[0].variable).toBeCloseTo(1.02, 3);
    for (const m of p.meses) {
      expect(m.totalGastos).toBeCloseTo(m.cuotas + m.suscripcionesYServicios + m.variable, 0);
      expect(m.ahorro).toBeCloseTo(m.ingresos - m.totalGastos, 0);
    }
    expect(p.mesMasPesado).toBe('2027-04');
  });
});

import { compararMeses } from '../src/analisis/resumen.js';

describe('comparar dos meses', () => {
  const ipc = new Map([['2026-10', 2], ['2026-11', 3]]);
  const c = compararMeses(movs, '2026-11', '2026-09', ipc);
  it('ordena los meses y separa variación nominal de real', () => {
    expect(c.a.mes).toBe('2026-09');
    expect(c.b.mes).toBe('2026-11');
    expect(c.inflacionEntreMesesPct).toBeCloseTo(5.1, 1);
    expect(c.variacionRealPct!).toBeLessThan(c.variacionNominalPct!);
  });
  it('detalla cada categoría y la suma cierra con el total', () => {
    expect(c.porCategoria.reduce((s, x) => s + x.b, 0)).toBeCloseTo(c.b.total, 0);
    expect(c.porCategoria.find((x) => x.categoria === 'Suscripciones')).toBeDefined();
  });
});
