import { mesDe, redondear, sumarMeses } from '../core/formato.js';
import type { Movimiento } from '../core/tipos.js';

export interface PlanCuotas {
  comercio: string;
  montoCuota: number;
  moneda: 'ARS' | 'USD';
  cuotaActual: number;
  cuotasTotal: number;
  cuotasRestantes: number;
  saldoPendiente: number;
  ultimaCuotaMes: string;
  ultimaVistaMes: string;
  fechaCompraEstimada: string;
}

/** Arma los planes en cuotas vigentes y cuánto comprometen de cada mes que viene. */
export function analizarCuotas(movs: Movimiento[], mesActual: string) {
  const planes = new Map<string, Movimiento>();
  for (const m of movs) {
    if (m.tipo !== 'gasto' || !m.cuotasTotal || m.cuotasTotal < 2 || !m.cuotaActual) continue;
    // Clave del plan: mismo comercio, misma cantidad de cuotas y mismo valor de cuota.
    // Se ancla al mes de la 1ra cuota para no mezclar dos compras iguales hechas en distintos meses.
    const mesPrimera = sumarMeses(mesDe(m.fecha), -(m.cuotaActual - 1));
    const k = `${m.comercio}|${m.cuotasTotal}|${Math.round(m.monto)}|${m.moneda}|${mesPrimera}`;
    const previo = planes.get(k);
    if (!previo || m.cuotaActual > previo.cuotaActual!) planes.set(k, m);
  }

  const vigentes: PlanCuotas[] = [];
  const compromiso = new Map<string, number>();
  for (const m of planes.values()) {
    const restantes = m.cuotasTotal! - m.cuotaActual!;
    const ultimaVista = mesDe(m.fecha);
    // Si ya pasaron más meses que cuotas restantes desde la última vista, el plan terminó.
    let mesesSinVer = 0;
    for (let x = ultimaVista; x < mesActual; x = sumarMeses(x, 1)) mesesSinVer++;
    const restantesHoy = restantes - Math.max(0, mesesSinVer - 1);
    if (restantesHoy <= 0) continue;
    const cuotaHoy = m.cuotasTotal! - restantesHoy;
    vigentes.push({
      comercio: m.comercio,
      montoCuota: m.monto,
      moneda: m.moneda,
      cuotaActual: cuotaHoy,
      cuotasTotal: m.cuotasTotal!,
      cuotasRestantes: restantesHoy,
      saldoPendiente: redondear(m.monto * restantesHoy),
      ultimaCuotaMes: sumarMeses(ultimaVista, restantes),
      ultimaVistaMes: ultimaVista,
      fechaCompraEstimada: sumarMeses(ultimaVista, -(m.cuotaActual! - 1)),
    });
    if (m.moneda !== 'ARS') continue;
    for (let i = 1; i <= restantes; i++) {
      const mes = sumarMeses(ultimaVista, i);
      if (mes < mesActual) continue; // el mes en curso cuenta si la cuota todavía no vino en un resumen
      compromiso.set(mes, (compromiso.get(mes) ?? 0) + m.monto);
    }
  }
  vigentes.sort((a, b) => b.saldoPendiente - a.saldoPendiente);
  return {
    planes: vigentes,
    totalPendienteARS: redondear(vigentes.filter((p) => p.moneda === 'ARS').reduce((s, p) => s + p.saldoPendiente, 0)),
    compromisoPorMes: [...compromiso]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([mes, total]) => ({ mes, total: redondear(total) })),
  };
}
