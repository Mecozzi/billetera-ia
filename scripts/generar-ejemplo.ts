import type { MovimientoNuevo } from '../src/core/tipos.js';

// Datos 100% inventados para la demo: ningún movimiento es real.
// Generador determinístico (misma semilla => mismos datos) para que tests y evals sean reproducibles.
function rng(semilla: number) {
  let s = semilla;
  return () => ((s = (s * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
}

export function generarMovimientosEjemplo(hasta = '2026-12-12'): MovimientoNuevo[] {
  const r = rng(42);
  const entre = (a: number, b: number) => Math.round((a + r() * (b - a)) / 10) * 10 + 0.0;
  const movs: MovimientoNuevo[] = [];
  const meses = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const f = (mes: string, dia: number) => `${mes}-${String(dia).padStart(2, '0')}`;
  const add = (fecha: string, descripcion: string, monto: number, extra: Partial<MovimientoNuevo> = {}) => {
    if (fecha > hasta) return;
    movs.push({ fecha, descripcion, monto: Math.round(monto * 100) / 100, moneda: 'ARS', tipo: 'gasto', origen: 'ejemplo', ...extra });
  };

  meses.forEach((mes, i) => {
    const infl = Math.pow(1.021, i); // los precios "de la demo" suben ~2% por mes
    add(f(mes, 1), 'ACREDITACION HABERES', 1_850_000 * infl, { tipo: 'ingreso' });
    if (i % 2 === 1) add(f(mes, 15), 'TRANSFERENCIA RECIBIDA HONORARIOS CONTABLES', entre(180_000, 260_000), { tipo: 'ingreso' });

    // Suscripciones (con aumentos para que el agente los detecte)
    add(f(mes, 5), 'NETFLIX.COM', i < 4 ? 11_999 : 14_999);
    add(f(mes, 9), 'SPOTIFY P1A2B3', i < 5 ? 4_599 : 5_299);
    if (i < 3) add(f(mes, 12), 'DLO*DISNEY PLUS', 8_499);
    add(f(mes, 18), 'GOOGLE *YOUTUBE PREMIUM', 3_699);
    add(f(mes, 3), 'CLAUDE.AI SUBSCRIPTION', 20, { moneda: 'USD' });
    add(f(mes, 2), 'SPINNING CENTER VILLA BALLESTER', i < 5 ? 45_000 : 52_000);

    // Servicios
    add(f(mes, 10), 'DEBITO AUTOMATICO PERSONAL FLOW', 38_000 * infl);
    add(f(mes, 14), 'EDENOR SA', entre(24_000, 41_000) * infl);
    add(f(mes, 16), 'METROGAS SA', (mes <= '2026-08' ? entre(38_000, 52_000) : entre(14_000, 22_000)) * infl);
    add(f(mes, 20), 'COMISION MANTENIMIENTO CUENTA', 6_900 * infl);

    // Supermercado
    for (let k = 0; k < 7; k++) {
      const super_ = ['COTO CICSA 0123', 'SUPERMERCADO DIA 4410', 'CARREFOUR EXPRESS 778', 'VERDULERIA DON JOSE'][k % 4];
      add(f(mes, 2 + k * 4), super_, (k % 4 === 3 ? entre(9_000, 16_000) : entre(28_000, 85_000)) * infl);
    }

    // Delivery: diciembre viene cargado (categoría disparada) + un pedido gigante (gasto inusual)
    const deliveries = mes === '2026-12' ? 9 : 5;
    for (let k = 0; k < deliveries; k++) {
      add(f(mes, Math.min(28, 3 + k * 3)), k % 2 ? 'MERPAGO*PEDIDOSYA' : 'RAPPI ARGENTINA', entre(14_000, 32_000) * infl);
    }
    if (mes === '2026-12') add(f(mes, 7), 'MERPAGO*PEDIDOSYA', 118_500);
    add(f(mes, 21), 'LA PANERA ROSA', entre(22_000, 38_000) * infl);

    // Transporte
    for (let k = 0; k < 4; k++) add(f(mes, 1 + k * 7), 'CARGA SUBE', 10_000 * infl);
    for (let k = 0; k < 3; k++) add(f(mes, 6 + k * 8), 'UBER *TRIP', entre(5_500, 14_000) * infl);

    // Salud, ropa, otros
    add(f(mes, 11), 'FARMACITY 112', entre(12_000, 34_000) * infl);
    if (i % 3 === 0) add(f(mes, 22), 'ZARA ARGENTINA', entre(45_000, 95_000) * infl);
    if (i % 2 === 0) add(f(mes, 24), 'PETSHOP PUPPIS', entre(18_000, 30_000) * infl);
    add(f(mes, 25), 'KIOSCO 24HS EL PASO', entre(3_000, 8_000) * infl);
  });

  // Compras en cuotas
  for (let c = 1; c <= 5; c++) add(f(meses[1 + c], 8), 'FRAVEGA SACIF HELADERA', 62_500, { cuotaActual: c, cuotasTotal: 12 });
  for (let c = 1; c <= 2; c++) add(f(meses[4 + c], 15), 'AEROLINEAS ARGENTINAS', 85_000, { cuotaActual: c, cuotasTotal: 6 });
  add('2026-09-19', 'UDEMY ONLINE COURSES', 14_999);

  // Doble cobro del proveedor de internet
  add('2026-12-11', 'DEBITO AUTOMATICO PERSONAL FLOW', 38_000 * Math.pow(1.021, 6));

  return movs.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export function aCSV(movs: MovimientoNuevo[]): string {
  const fmt = (n: number) => n.toFixed(2).replace('.', ',');
  const filas = movs.map((m) =>
    [
      m.fecha.split('-').reverse().join('/'),
      `"${m.descripcion}"`,
      (m.tipo === 'gasto' ? '-' : '') + fmt(m.monto),
      m.moneda,
      m.cuotasTotal ? `${m.cuotaActual}/${m.cuotasTotal}` : '',
    ].join(';'),
  );
  return ['Fecha;Descripción;Importe;Moneda;Cuota', ...filas].join('\n') + '\n';
}
