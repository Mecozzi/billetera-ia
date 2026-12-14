import { describe, expect, it } from 'vitest';
import { parsearFecha, parsearMonto, sumarMeses } from '../src/core/formato.js';
import { normalizarComercio } from '../src/core/comercios.js';
import { parsearCSV } from '../src/importadores/csv.js';
import { parsearTextoResumen } from '../src/importadores/resumen-tarjeta.js';

describe('formato', () => {
  it.each([
    ['1.234,56', 1234.56],
    ['-1.234,56', -1234.56],
    ['$ 12.000', 12000],
    ['1,234.56', 1234.56],
    ['(500,00)', -500],
    ['45.833,25-', -45833.25],
    ['10,99', 10.99],
  ])('parsea el monto %s', (entrada, esperado) => expect(parsearMonto(entrada)).toBe(esperado));

  it('parsea fechas argentinas e ISO', () => {
    expect(parsearFecha('05/11/26')).toBe('2026-11-05');
    expect(parsearFecha('2026-03-09')).toBe('2026-03-09');
    expect(parsearFecha('7-1', 2027)).toBe('2027-01-07');
    expect(() => parsearFecha('31/13/2026')).toThrow();
  });

  it('suma meses cruzando el año', () => expect(sumarMeses('2026-11', 3)).toBe('2027-02'));
});

describe('normalizarComercio', () => {
  it.each([
    ['MERPAGO*PEDIDOSYA 8847', 'PedidosYa'],
    ['DLO*DISNEY PLUS', 'Disney+'],
    ['NETFLIX.COM', 'Netflix'],
    ['COTO CICSA 0123', 'Coto'],
    ['FRAVEGA SACIF', 'Frávega'],
    ['LA PANERA ROSA SRL', 'La Panera Rosa'],
    ['DEBITO AUTOMATICO PERSONAL FLOW', 'Personal'],
  ])('%s -> %s', (desc, esperado) => expect(normalizarComercio(desc)).toBe(esperado));
});

describe('CSV de banco', () => {
  it('detecta columnas y formato argentino con ;', () => {
    const csv = 'Fecha;Concepto;Importe;Moneda\n05/11/2026;NETFLIX.COM;-14.999,00;ARS\n01/11/2026;ACREDITACION HABERES;1.900.000,00;ARS\n';
    const { movimientos, errores } = parsearCSV(csv, 'banco.csv');
    expect(errores).toEqual([]);
    expect(movimientos).toMatchObject([
      { fecha: '2026-11-05', monto: 14999, tipo: 'gasto' },
      { fecha: '2026-11-01', monto: 1_900_000, tipo: 'ingreso' },
    ]);
  });

  it('soporta columnas débito / crédito y cuotas', () => {
    const csv = 'fecha,detalle,debito,credito,cuota\n2026-10-08,FRAVEGA,"62.500,00",,3/12\n2026-10-09,DEVOLUCION,,"1.000,00",\n';
    const { movimientos } = parsearCSV(csv, 'x.csv');
    expect(movimientos[0]).toMatchObject({ monto: 62500, tipo: 'gasto', cuotaActual: 3, cuotasTotal: 12 });
    expect(movimientos[1]).toMatchObject({ monto: 1000, tipo: 'ingreso' });
  });

  it('reporta filas inválidas sin frenar la importación', () => {
    const { movimientos, errores } = parsearCSV('fecha;descripcion;monto\nhola;X;-1\n01/01/2026;Y;-2\n', 'x.csv');
    expect(movimientos).toHaveLength(1);
    expect(errores[0].fila).toBe(2);
  });

  it('explica qué columnas faltan', () => expect(() => parsearCSV('a;b\n1;2', 'x.csv')).toThrow(/columnas/));
});

describe('resumen de tarjeta', () => {
  const texto = `
BANCO EJEMPLO - VISA                  RESUMEN DE CUENTA
SALDO ANTERIOR                                   512.300,00
SU PAGO EN PESOS                                -512.300,00
FECHA     COMPROBANTE  DETALLE                              PESOS        DOLARES
08-10-26  004512       FRAVEGA SACIF          C.03/12   62.500,00
05-11-26  118833       NETFLIX.COM                      14.999,00
03-11-26  220011       CLAUDE.AI SUBSCRIPTION                 0,00        20,00
12-11-26  998877       BONIFICACION PROMO                -3.000,00
TOTAL CONSUMOS                                   74.499,00
`;
  it('extrae consumos, cuotas, dólares y devoluciones; ignora saldos y pagos', () => {
    const { movimientos } = parsearTextoResumen(texto, 'visa.pdf', 2026);
    expect(movimientos).toHaveLength(4);
    expect(movimientos[0]).toMatchObject({ fecha: '2026-10-08', monto: 62500, cuotaActual: 3, cuotasTotal: 12, moneda: 'ARS' });
    expect(movimientos[1]).toMatchObject({ descripcion: 'NETFLIX.COM', monto: 14999 });
    expect(movimientos[2]).toMatchObject({ moneda: 'USD', monto: 20 });
    expect(movimientos[3]).toMatchObject({ tipo: 'ingreso', monto: 3000 });
  });
});
