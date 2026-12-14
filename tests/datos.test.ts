import { describe, expect, it } from 'vitest';
import { abrirDB, insertarMovimientos, listarMovimientos, buscarRegla, guardarRegla } from '../src/core/db.js';
import { categorizarPendientes, recategorizarComercio } from '../src/core/categorizador.js';
import type { MovimientoNuevo } from '../src/core/tipos.js';
import { clienteFalso, usoHerramienta } from './helpers.js';

const mov = (descripcion: string, monto = 1000, fecha = '2026-11-01'): MovimientoNuevo => ({
  fecha,
  descripcion,
  monto,
  moneda: 'ARS',
  tipo: 'gasto',
  origen: 'test',
});

describe('importación idempotente', () => {
  it('reimportar el mismo resumen no duplica', () => {
    const db = abrirDB(':memory:');
    const lote = [mov('COTO 1'), mov('NETFLIX.COM', 14999)];
    expect(insertarMovimientos(db, lote).insertados).toBe(2);
    expect(insertarMovimientos(db, lote)).toMatchObject({ insertados: 0, duplicados: 2 });
  });

  it('dos compras idénticas el mismo día en el mismo archivo son dos movimientos', () => {
    const db = abrirDB(':memory:');
    expect(insertarMovimientos(db, [mov('CAFE'), mov('CAFE')]).insertados).toBe(2);
    expect(insertarMovimientos(db, [mov('CAFE'), mov('CAFE')]).insertados).toBe(0);
  });
});

describe('categorizador en cascada', () => {
  it('usa reglas, después la IA (una sola llamada, por comercio único) y aprende', async () => {
    const db = abrirDB(':memory:');
    insertarMovimientos(db, [mov('NETFLIX.COM'), mov('LA PANERA ROSA'), mov('LA PANERA ROSA', 2000, '2026-11-02'), mov('OPTICA LUX')]);
    const { cliente, llamadas } = clienteFalso([
      {
        stop: 'tool_use',
        content: [
          usoHerramienta('t1', 'clasificar', {
            clasificaciones: [
              { comercio: 'La Panera Rosa', categoria: 'Delivery y restaurantes' },
              { comercio: 'Optica Lux', categoria: 'Salud y bienestar' },
            ],
          }),
        ],
      },
    ]);
    const r = await categorizarPendientes(db, cliente);
    expect(llamadas).toHaveLength(1);
    expect(r.porOrigen).toEqual({ aprendido: 0, regla: 1, ia: 3, sin_clasificar: 0 });
    expect(buscarRegla(db, 'La Panera Rosa')).toEqual({ categoria: 'Delivery y restaurantes', origen: 'ia' });

    // La próxima vez no se consulta a la IA
    insertarMovimientos(db, [mov('LA PANERA ROSA', 3000, '2026-12-01')]);
    const r2 = await categorizarPendientes(db, null);
    expect(r2.porOrigen.aprendido).toBe(1);
  });

  it('si la IA falla, no rompe: queda en "Otros"', async () => {
    const db = abrirDB(':memory:');
    insertarMovimientos(db, [mov('COMERCIO RARO')]);
    const r = await categorizarPendientes(db, { messages: { create: async () => Promise.reject(new Error('timeout')) } });
    expect(r.porOrigen.sin_clasificar).toBe(1);
    expect(listarMovimientos(db)[0].categoria).toBe('Otros');
  });

  it('la corrección del usuario manda y la IA no la pisa', () => {
    const db = abrirDB(':memory:');
    insertarMovimientos(db, [mov('PETSHOP PUPPIS'), mov('PETSHOP PUPPIS', 5, '2026-11-09')]);
    expect(recategorizarComercio(db, 'Petshop Puppis', 'Hogar y electrónica')).toBe(2);
    guardarRegla(db, 'Petshop Puppis', 'Otros', 'ia');
    expect(buscarRegla(db, 'Petshop Puppis')).toEqual({ categoria: 'Hogar y electrónica', origen: 'usuario' });
  });
});
