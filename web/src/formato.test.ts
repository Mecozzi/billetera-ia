import { describe, expect, it } from 'vitest';
import { compacto, nombreMes, pct, fechaCorta, leerMonto } from './formato';

describe('formato', () => {
  it('abrevia montos', () => {
    expect(compacto(1_250_000)).toBe('$1,3 M');
    expect(compacto(85_400)).toBe('$85 k');
  });
  it('porcentajes con signo', () => {
    expect(pct(12.34)).toBe('+12,3%');
    expect(pct(-5)).toBe('-5%');
    expect(pct(null)).toBe('—');
  });
  it('meses y fechas', () => {
    expect(nombreMes('2026-11')).toBe('nov 26');
    expect(fechaCorta('2027-01-02')).toBe('2 ene');
  });
});

describe('leerMonto (lo que la persona escribe al anotar)', () => {
  it('entiende el formato argentino y el sin formato', () => {
    expect(leerMonto('3.500')).toBe(3500);
    expect(leerMonto('2.500,50')).toBe(2500.5);
    expect(leerMonto('$ 1.234.567')).toBe(1234567);
    expect(leerMonto('2500.5')).toBe(2500.5);
    expect(leerMonto('15000')).toBe(15000);
  });
  it('rechaza lo que no es un monto válido', () => {
    expect(leerMonto('')).toBeNull();
    expect(leerMonto('abc')).toBeNull();
    expect(leerMonto('0')).toBeNull();
  });
});
