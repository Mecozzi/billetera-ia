import { afterEach, describe, expect, it, vi } from 'vitest';
import { abrirDB } from '../src/core/db.js';
import { MercadoAPI } from '../src/externos/mercado.js';

afterEach(() => vi.unstubAllGlobals());

describe('datos de mercado', () => {
  it('cachea la cotización y no vuelve a pedirla dentro del TTL', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ compra: 1000, venta: 1050, fechaActualizacion: '2026-12-12T15:00:00Z' })));
    vi.stubGlobal('fetch', fetch);
    let ahora = 0;
    const m = new MercadoAPI(abrirDB(':memory:'), () => ahora);
    expect((await m.dolarActual('blue')).fuente).toBe('api');
    ahora = 10 * 60 * 1000;
    expect(await m.dolarActual('blue')).toMatchObject({ venta: 1050, fuente: 'cache' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sin conexión usa el último dato guardado o, si no hay, valores de ejemplo', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    const m = new MercadoAPI(abrirDB(':memory:'));
    expect((await m.dolarActual('mep')).fuente).toBe('ejemplo');
    expect((await m.inflacionMensual()).fuente).toBe('ejemplo');
  });

  it('busca la cotización histórica del día (o la anterior más cercana)', async () => {
    const serie = [
      { compra: 1, venta: 100, fecha: '2026-11-01' },
      { compra: 1, venta: 110, fecha: '2026-11-04' },
      { compra: 1, venta: 120, fecha: '2026-11-08' },
    ];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(serie))));
    const m = new MercadoAPI(abrirDB(':memory:'));
    expect((await m.dolarEn('oficial', '2026-11-06')).venta).toBe(110); // fin de semana: usa el viernes
  });
});
