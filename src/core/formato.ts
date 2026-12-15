const ars = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const usd = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

export const pesos = (n: number) => ars.format(Math.round(n));
export const dolares = (n: number) => usd.format(n);
export const redondear = (n: number, dec = 2) => Math.round(n * 10 ** dec) / 10 ** dec;

/** "1.234,56" | "-1234.56" | "$ 1.234" | "(1.234,56)" -> número */
export function parsearMonto(valor: string | number): number {
  if (typeof valor === 'number') return valor;
  let s = valor.trim().replace(/\s|\$|ARS|U\$S|USD/gi, '');
  let negativo = false;
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith('-')) {
    negativo = !negativo;
    s = s.slice(1);
  }
  if (s.endsWith('-')) {
    negativo = !negativo;
    s = s.slice(0, -1);
  }
  const ultimaComa = s.lastIndexOf(',');
  const ultimoPunto = s.lastIndexOf('.');
  if (ultimaComa > ultimoPunto) {
    s = s.replace(/\./g, '').replace(',', '.'); // formato AR: 1.234,56
  } else if (ultimoPunto > ultimaComa && ultimaComa !== -1) {
    s = s.replace(/,/g, ''); // formato US: 1,234.56
  } else if (ultimoPunto !== -1 && /^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ''); // 1.234 (miles sin decimales)
  }
  const n = Number(s);
  if (Number.isNaN(n)) throw new Error(`Monto inválido: "${valor}"`);
  return negativo ? -n : n;
}

const MESES: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7,
  ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};

/** dd/mm/yyyy | dd-mm-yy | yyyy-mm-dd | dd/mm (con año por defecto) | 26-Oct-26 | 19 Nov 26 -> YYYY-MM-DD */
export function parsearFecha(valor: string, anioPorDefecto?: number): string {
  const s = valor.trim();
  const conNombre = s.match(/^(\d{1,2})[-\s.]([A-Za-z]{3})[A-Za-z]*\.?[-\s.](\d{2,4})$/);
  if (conNombre) {
    const mes = MESES[conNombre[2].toLowerCase()];
    if (!mes) throw new Error(`Fecha inválida: "${valor}"`);
    let anio = Number(conNombre[3]);
    if (anio < 100) anio += 2000;
    return `${anio}-${String(mes).padStart(2, '0')}-${conNombre[1].padStart(2, '0')}`;
  }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?$/);
  if (m) {
    let anio = m[3] ? Number(m[3]) : anioPorDefecto;
    if (anio === undefined) throw new Error(`Fecha sin año: "${valor}"`);
    if (anio < 100) anio += 2000;
    const mes = Number(m[2]);
    const dia = Number(m[1]);
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) throw new Error(`Fecha inválida: "${valor}"`);
    return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  }
  throw new Error(`Fecha inválida: "${valor}"`);
}

export const mesDe = (fecha: string) => fecha.slice(0, 7);

export function sumarMeses(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function diasDelMes(mes: string): number {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
}

export function rangoMeses(desde: string, hasta: string): string[] {
  const meses: string[] = [];
  for (let m = desde; m <= hasta; m = sumarMeses(m, 1)) meses.push(m);
  return meses;
}

export const hoyISO = () => new Date().toISOString().slice(0, 10);
