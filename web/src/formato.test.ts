import { describe, expect, it } from 'vitest';
import { compacto, nombreMes, pct, fechaCorta } from './formato';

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
