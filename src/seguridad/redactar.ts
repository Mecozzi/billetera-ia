/**
 * Minimización de datos: antes de guardar (y por lo tanto antes de que nada llegue a la IA)
 * se enmascaran identificadores que a veces aparecen en las descripciones de los bancos.
 * Para categorizar alcanza con el nombre del comercio; el resto no se necesita.
 */
const REGLAS: Array<[RegExp, (m: string) => string]> = [
  // Emails
  [/[\w.+-]+@[\w-]+\.[\w.]+/g, () => '[email]'],
  // CBU / CVU: 22 dígitos
  [/\b\d{22}\b/g, (m) => `[CBU …${m.slice(-4)}]`],
  // Tarjetas: 13 a 19 dígitos, con o sin espacios/guiones
  [/\b(?:\d[ -]?){12,18}\d\b/g, (m) => `[tarjeta …${m.replace(/\D/g, '').slice(-4)}]`],
  // CUIT / CUIL: 20-12345678-9 o 11 dígitos
  [/\b(20|23|24|27|30|33|34)-?\d{8}-?\d\b/g, () => '[CUIT]'],
  // DNI precedido de la palabra
  [/\bDNI:?\s*\d{1,2}\.?\d{3}\.?\d{3}\b/gi, () => '[DNI]'],
  // Alias de transferencia (palabra.palabra.palabra)
  [/\b[a-z0-9]+\.[a-z0-9]+\.[a-z0-9]+\b/gi, (m) => (/\.(com|ar|net|org)\b/i.test(m) ? m : '[alias]')],
];

export function redactar(texto: string): string {
  let s = texto;
  for (const [re, f] of REGLAS) s = s.replace(re, f);
  // Tope de largo: una descripción bancaria no necesita más, y acota texto arbitrario que podría
  // usarse para inyectar instrucciones al modelo.
  return s.slice(0, 120);
}
