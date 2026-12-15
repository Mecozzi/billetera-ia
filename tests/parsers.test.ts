import { describe, expect, it } from 'vitest';
import { parsearFecha, parsearMonto, sumarMeses } from '../src/core/formato.js';
import { categoriaPorReglas, normalizarComercio } from '../src/core/comercios.js';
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
    // Sin fecha de cierre en el texto, las cuotas toman la del último consumo del resumen
    expect(movimientos[0]).toMatchObject({ fecha: '2026-11-12', monto: 62500, cuotaActual: 3, cuotasTotal: 12, moneda: 'ARS' });
    expect(movimientos[1]).toMatchObject({ descripcion: 'NETFLIX.COM', monto: 14999 });
    expect(movimientos[2]).toMatchObject({ moneda: 'USD', monto: 20 });
    expect(movimientos[3]).toMatchObject({ tipo: 'ingreso', monto: 3000 });
  });
});

describe('formatos reales de resúmenes argentinos (datos inventados, mismo formato que Provincia, ICBC y Galicia)', () => {
  it('Visa: "Cuota 01/06", comprobantes con sufijo, consumos en USD e imputación al cierre', () => {
    const texto = `
CIERRE ACTUAL: 19 Nov 26
02.11.26             SU PAGO EN PESOS                                  1.000,00-
20.02.26  000111*    MUEBLERIA EJEMPLO            Cuota 09/09         50.000,00
04.11.26  222333*    MERPAGO*TIENDAPRUEBA         Cuota 01/06         12.345,67
07.11.26  444555K    MERPAGO*JUGUETERIA                               8.000,00
23.10.26  666777K    DISNEY PLUS                                      9.999,00
08.11.26  888999     APPLE.COM BILL  ABCD1234 USD      2,99                          2,99
19.11.26             DB.RG 5617  30% (      1000,00 )                    300,00
Tarjeta 0000 Total Consumos de TITULAR EJEMPLO                         18.299,00     2,99`;
    const { movimientos, cierre } = parsearTextoResumen(texto, 'visa.pdf');
    expect(cierre).toBe('2026-11-19');
    expect(movimientos).toHaveLength(6);
    expect(movimientos[0]).toMatchObject({ descripcion: 'MUEBLERIA EJEMPLO', cuotaActual: 9, cuotasTotal: 9, fecha: '2026-11-19', monto: 50000 });
    expect(movimientos[1]).toMatchObject({ cuotaActual: 1, cuotasTotal: 6, fecha: '2026-11-19' });
    expect(movimientos[2]).toMatchObject({ fecha: '2026-11-19', cuotasTotal: null }); // imputado al resumen
    expect(movimientos[4]).toMatchObject({ moneda: 'USD', monto: 2.99 });
    expect(movimientos[5]).toMatchObject({ monto: 300 });
  });

  it('"C.04/06" y cuota suelta "04/06" con comprobante después', () => {
    const conC = parsearTextoResumen(
      `CIERRE ACTUAL 19 Nov 26\n01.08.26  000123*  PAYU*AR*ZAPATERIA         C.04/06          10.000,00\n16.11.26  000456*  WWW.AGUAEJEMPLO.COM.AR                      20.000,00`,
      'visa2.pdf',
    ).movimientos;
    expect(conC[0]).toMatchObject({ cuotaActual: 4, cuotasTotal: 6, fecha: '2026-11-19', monto: 10000 });
    expect(conC[1]).toMatchObject({ fecha: '2026-11-19', monto: 20000 });

    const suelta = parsearTextoResumen(
      `Cierre actual 26-Nov-26\n13-08-26  *  TEATRO EJEMPLO      04/06   000001   5.000,00\n14-11-26  *  MERPAGO*TIENDA DEMO    01/03   000002   3.000,00`,
      'visa3.pdf',
    ).movimientos;
    expect(suelta[0]).toMatchObject({ descripcion: 'TEATRO EJEMPLO', cuotaActual: 4, cuotasTotal: 6, fecha: '2026-11-26', monto: 5000 });
    expect(suelta[1]).toMatchObject({ cuotaActual: 1, cuotasTotal: 3 });
  });

  it('Mastercard: fechas con el mes en letras y consumos del exterior "(USA,USD, ...)"', () => {
    const { movimientos, cierre } = parsearTextoResumen(
      `Estado del cuenta al:    19-Nov-26\n26-Oct-26  SERVICIO* WEB(USA,USD,      10,00)   00001        10,00\n05-Nov-26  Software*App(USA,ARS,    1500,00)   00002         1,00`,
      'master.pdf',
    );
    expect(cierre).toBe('2026-11-19');
    expect(movimientos).toEqual([
      expect.objectContaining({ fecha: '2026-11-19', descripcion: 'SERVICIO* WEB', moneda: 'USD', monto: 10 }),
      expect.objectContaining({ fecha: '2026-11-19', descripcion: 'Software*App', moneda: 'USD', monto: 1 }),
    ]);
  });

  it('reconoce comercios típicos', () => {
    expect(normalizarComercio('MOVISTAR ARENA')).toBe('Movistar Arena');
    expect(normalizarComercio('APPLE.COM BILL ABCD1234 USD')).toBe('Apple');
    expect(normalizarComercio('ANTHROPIC* CLAUD')).toBe('Claude');
  });
});

describe('limpieza de nombres de comercios', () => {
  it.each([
    ['DERMOCOSMETICA EJEMPLO S. A.', 'Dermocosmetica Ejemplo'],
    ['DLO*Gimnasio Demo |', 'Gimnasio Demo'],
    ['ASEGURADORA SEG CUO123456789', 'Aseguradora Seg'],
    ['MERPAGO*JUGUETERIA', 'Jugueteria'],
    ['PAYU*AR*ZAPATERIA', 'Zapateria'],
  ])('%s -> %s', (d, e) => expect(normalizarComercio(d)).toBe(e));
});

import { esResumenDeCuenta, parsearTextoCuenta } from '../src/importadores/resumen-cuenta.js';

describe('resumen de cuenta / billetera (formato del extractor de PDF, datos inventados)', () => {
  const texto = `1/2
RESUMEN DE CUENTA EN PESOS
Saldo inicial: $ 1.000,00
Entradas: $ 500.100,00
Salidas: $ -480.000,00
Saldo final: $ 21.100,00
DETALLE DE MOVIMIENTOS
FechaDescripción
ID de la
operación
ValorSaldo
01-11-2026
Transferencia recibida 
TITULAR EJEMPLO
111111111111$ 500.000,00$ 501.000,00
02-11-2026
Pago con QR Supermercados Dia
222222222222$ -30.000,00$ 471.000,00
03-11-2026
Pago de resumen Tarjeta de 
crédito
333333333333$ -400.000,00$ 71.000,00
04-11-2026
Rendimientos
444444444444$ 100,00$ 71.100,00

Fecha de generación: 14-12-2026
Empresa Ejemplo S.R.L. Encuentra nuestros canales de consulta
2/2
FechaDescripción
ID de la
operación
ValorSaldo
13-12-2026
Pago RAPPI ARG SAS
555555555555$ -50.000,00$ 21.100,00`;

  it('detecta el tipo de resumen', () => expect(esResumenDeCuenta(texto)).toBe(true));

  it('lee descripciones en varias líneas, verifica saldos y no mezcla el pie de página', () => {
    const r = parsearTextoCuenta(texto, 'cuenta.pdf');
    expect(r.inconsistencias).toBe(0);
    expect(r.movimientos.map((m) => [m.fecha, m.descripcion, m.tipo, m.monto])).toEqual([
      ['2026-11-01', 'Transferencia recibida TITULAR EJEMPLO', 'ingreso', 500000],
      ['2026-11-02', 'Pago con QR Supermercados Dia', 'gasto', 30000],
      ['2026-11-03', 'Pago de resumen Tarjeta de crédito', 'gasto', 400000],
      ['2026-11-04', 'Rendimientos', 'ingreso', 100],
      ['2026-12-13', 'Pago RAPPI ARG SAS', 'gasto', 50000],
    ]);
  });

  it('marca cuando un saldo no cierra (línea mal leída)', () => {
    expect(parsearTextoCuenta(texto.replace('$ -30.000,00$ 471.000,00', '$ -3.000,00$ 471.000,00'), 'x').inconsistencias).toBe(1);
  });

  it('pagar la tarjeta no cuenta como gasto (evita contar dos veces)', () => {
    expect(categoriaPorReglas(normalizarComercio('Pago de resumen Tarjeta de crédito'), 'Pago de resumen Tarjeta de crédito', 'gasto')).toBe('Transferencias');
    expect(categoriaPorReglas('Rendimientos', 'Rendimientos', 'ingreso')).toBe('Ingresos');
    expect(normalizarComercio('Pago con QR Supermercados Dia')).toBe('Día');
  });
});

describe('CSV con categoría', () => {
  it('respeta la columna categoría si coincide con una categoría conocida', () => {
    const csv = 'fecha,descripcion,monto,categoria\n2026-11-03,KIOSCO LA ESQUINA,-1500,Supermercado\n2026-11-04,ALGO RARO,-200,Inventada\n';
    const { movimientos } = parsearCSV(csv, 'respaldo.csv');
    expect(movimientos[0].categoria).toBe('Supermercado');
    expect(movimientos[1].categoria).toBeUndefined();
  });
});
