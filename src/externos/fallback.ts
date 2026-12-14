// VALORES DE EJEMPLO, usados solo si no hay conexión con las APIs públicas.
// No son cotizaciones ni índices oficiales: en producción se consultan dolarapi.com y api.argentinadatos.com.
export const FALLBACK_DOLAR_ACTUAL = {
  oficial: { compra: 1415, venta: 1465, fecha: '2026-12-10' },
  blue: { compra: 1460, venta: 1490, fecha: '2026-12-10' },
  mep: { compra: 1468, venta: 1474, fecha: '2026-12-10' },
  tarjeta: { compra: 1840, venta: 1905, fecha: '2026-12-10' },
} as const;

export const FALLBACK_INFLACION: Record<string, number> = {
  '2026-01': 2.2,
  '2026-02': 2.1,
  '2026-03': 2.4,
  '2026-04': 2.0,
  '2026-05': 1.9,
  '2026-06': 2.1,
  '2026-07': 2.3,
  '2026-08': 2.0,
  '2026-09': 1.8,
  '2026-10': 2.2,
  '2026-11': 2.1,
  '2026-12': 2.0,
};
