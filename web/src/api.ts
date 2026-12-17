export class NoAutenticado extends Error {}

async function req<T>(ruta: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api${ruta}`, { credentials: 'same-origin', ...init });
  const body = await r.json().catch(() => ({}));
  if (r.status === 401 && ruta !== '/login') throw new NoAutenticado(body.error);
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body as T;
}

export interface Estado { desde: string | null; hasta: string | null; cantidad: number; hoy: string; chatDisponible: boolean }
export interface Resumen {
  mes: string; gastosARS: number; ingresosARS: number; balanceARS: number; gastosUSD: number; vsMesAnteriorPct: number | null; comparadoHastaDia: number | null;
  porCategoria: Array<{ categoria: string; total: number; pctDelTotal: number; vsMesAnteriorPct: number | null }>;
  topComercios: Array<{ comercio: string; total: number; cantidad: number }>;
}
export interface Suscripcion {
  comercio: string; tipo: 'suscripcion' | 'servicio'; moneda: 'ARS' | 'USD'; montoActual: number; ultimoAumentoPct: number | null;
  aumentoDesdeInicioPct: number; inflacionMismoPeriodoPct: number | null; proximoCobroEstimado: string; costoAnualEstimado: number;
}
export interface Cuotas {
  planes: Array<{ comercio: string; montoCuota: number; cuotaActual: number; cuotasTotal: number; saldoPendiente: number; ultimaCuotaMes: string }>;
  totalPendienteARS: number;
  compromisoPorMes: Array<{ mes: string; total: number }>;
}
export interface Anomalia { tipo: 'gasto_inusual' | 'posible_duplicado' | 'categoria_disparada'; detalle: string }
export interface Proyeccion { gastadoHastaHoy: number; proyeccionCierre: number; promedioUltimos3Meses: number; vsPromedioPct: number | null; ritmoVsHabitualPct: number | null; diaDelMes: number; diasDelMes: number }
export interface Presupuesto { categoria: string; presupuesto: number; gastado: number; usadoPct: number; estado: 'excedido' | 'vas_rapido' | 'en_linea'; disponiblePorDia: number }
export interface Meta { meta: string; objetivoUsd: number; ahorradoUsd: number; faltaUsd: number; ahorroNecesarioPorMesUsd: number; ahorroPromedioRealPorMesUsd: number; llega: boolean; fechaObjetivo: string }
export interface PuntoEvolucion { mes: string; gastos: number; gastosEnPesosDeHoy: number; fuente: string }
export interface AccionPendiente { id: string; herramienta: string; input: Record<string, unknown> }
export interface MesProyectado { mes: string; ingresos: number; cuotas: number; suscripcionesYServicios: number; variable: number; totalGastos: number; ahorro: number; ahorroUSD: number | null; detalleCuotas: Array<{ comercio: string; monto: number; cuota: string }> }
export interface ProximosMeses {
  meses: MesProyectado[];
  supuestos: { inflacionMensualPct: number; mesesDeHistoria: number; ingresoMensualBase: number };
  alivios: Array<{ comercio: string; ultimaCuota: string; liberaPorMes: number; desde: string }>;
  mesMasPesado: string | null;
}
export interface Comparacion {
  a: { mes: string; total: number };
  b: { mes: string; total: number };
  variacionNominalPct: number | null;
  variacionRealPct: number | null;
  inflacionEntreMesesPct: number;
  porCategoria: Array<{ categoria: string; a: number; b: number; diferencia: number; variacionNominalPct: number | null; variacionRealPct: number | null }>;
}
export interface Movimiento { id: number; fecha: string; descripcion: string; origen: string; comercio: string; categoria: string; monto: number; moneda: 'ARS' | 'USD'; tipo: 'gasto' | 'ingreso'; cuotaActual: number | null; cuotasTotal: number | null }
export interface RespuestaChat { texto: string; pasos: Array<{ herramienta: string; ok: boolean; ms: number }>; pendientes: AccionPendiente[] }

const JSON_H = { 'content-type': 'application/json' };
const post = <T>(ruta: string, datos: unknown) => req<T>(ruta, { method: 'POST', headers: JSON_H, body: JSON.stringify(datos) });
const patch = <T>(ruta: string, datos: unknown) => req<T>(ruta, { method: 'PATCH', headers: JSON_H, body: JSON.stringify(datos) });

export interface NuevoMovimiento { fecha: string; descripcion: string; monto: number; tipo: 'gasto' | 'ingreso'; categoria: string }

export const api = {
  sesion: () => req<{ requiereClave: boolean; autenticado: boolean }>('/sesion'),
  login: (clave: string) => post<{ ok: true }>('/login', { clave }),
  logout: () => post<{ ok: true }>('/logout', {}),
  decidir: (id: string, decision: 'confirmar' | 'cancelar', sesion: string) => post<{ ok: boolean }>(`/acciones/${id}/${decision}`, { sesion }),
  borrarTodo: () => post<{ ok: true }>('/borrar-datos', { confirmacion: 'BORRAR TODO' }),
  estado: () => req<Estado>('/estado'),
  resumen: (mes?: string) => req<Resumen>(`/resumen${mes ? `?mes=${mes}` : ''}`),
  suscripciones: () => req<Suscripcion[]>('/suscripciones'),
  cuotas: () => req<Cuotas>('/cuotas'),
  anomalias: (mes?: string) => req<Anomalia[]>(`/anomalias${mes ? `?mes=${mes}` : ''}`),
  proyeccion: () => req<Proyeccion>('/proyeccion'),
  presupuestos: () => req<Presupuesto[]>('/presupuestos'),
  metas: () => req<Meta[]>('/metas'),
  meses: () => req<string[]>('/meses'),
  comparar: (a: string, b: string) => req<Comparacion>(`/comparar?a=${a}&b=${b}`),
  movimientosDelMes: (mes: string) => req<Movimiento[]>(`/movimientos?desde=${mes}-01&hasta=${mes}-31&limite=500`),
  proximosMeses: () => req<ProximosMeses>('/proximos-meses?meses=4'),
  evolucion: () => req<PuntoEvolucion[]>('/evolucion?meses=6'),
  anotar: (m: NuevoMovimiento) => post<{ id: number }>('/movimientos', m),
  editar: (id: number, cambios: Partial<NuevoMovimiento> & { aplicarAlComercio?: boolean }) =>
    patch<{ movimiento: Movimiento; afectados: number }>(`/movimientos/${id}`, cambios),
  borrarMovimiento: (id: number) => req<{ ok: true }>(`/movimientos/${id}`, { method: 'DELETE' }),
  chat: (mensaje: string, sesion: string) => post<RespuestaChat>('/chat', { mensaje, sesion }),
  importar: (archivo: File) => {
    const fd = new FormData();
    fd.append('archivo', archivo);
    return req<{ insertados: number; duplicados: number; errores: string[] }>('/importar', { method: 'POST', body: fd });
  },
};
