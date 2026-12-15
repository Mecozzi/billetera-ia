import type { Categoria } from './tipos.js';

// Prefijos de procesadores de pago y ruido que los bancos agregan a la descripción.
const PREFIJOS = /^(PAGO CON QR|PAGO EN TIENDA F[IÍ]SICA|PAGO EN|MERPAGO\*|MP\*|DLO\*|PAYU\*AR\*|PAYU\*|PAYU AR\*|SQ \*|PP\*|PAYPAL \*|GOOGLE \*|APPLE\.COM\/BILL|DEBITO AUTOMATICO|DEB AUT|COMPRA DEBITO|COMPRA|PAGO)\s*/i;

const ALIAS: Array<[RegExp, string]> = [
  [/NETFLIX/i, 'Netflix'],
  [/SPOTIFY/i, 'Spotify'],
  [/DISNEY/i, 'Disney+'],
  [/YOUTUBE|GOOGLE YOUTUBE/i, 'YouTube Premium'],
  [/HBO|^MAX\b/i, 'Max'],
  [/PRIME VIDEO|AMAZON PRIME/i, 'Prime Video'],
  [/PEDIDOS ?YA/i, 'PedidosYa'],
  [/RAPPI/i, 'Rappi'],
  [/UBER ?EATS/i, 'Uber Eats'],
  [/UBER/i, 'Uber'],
  [/CABIFY/i, 'Cabify'],
  [/DIDI/i, 'DiDi'],
  [/SUBE/i, 'SUBE'],
  [/COTO/i, 'Coto'],
  [/CARREFOUR/i, 'Carrefour'],
  [/\bDIA\b|SUPERMERCADO DIA/i, 'Día'],
  [/JUMBO/i, 'Jumbo'],
  [/DISCO\b/i, 'Disco'],
  [/CHANGOMAS|MAS ONLINE/i, 'ChangoMás'],
  [/FARMACITY/i, 'Farmacity'],
  [/EDENOR/i, 'Edenor'],
  [/EDESUR/i, 'Edesur'],
  [/METROGAS/i, 'Metrogas'],
  [/NATURGY|GAS BAN/i, 'Naturgy'],
  [/TELECENTRO/i, 'Telecentro'],
  [/AYSA/i, 'AySA'],
  [/PERSONAL|TELECOM/i, 'Personal'],
  [/MOVISTAR ARENA/i, 'Movistar Arena'],
  [/MOVISTAR/i, 'Movistar'],
  [/CLARO/i, 'Claro'],
  [/FRAVEGA/i, 'Frávega'],
  [/GARBARINO/i, 'Garbarino'],
  [/AEROLINEAS|AEROLÍNEAS/i, 'Aerolíneas Argentinas'],
  [/DESPEGAR/i, 'Despegar'],
  [/STARBUCKS/i, 'Starbucks'],
  [/MOSTAZA/i, 'Mostaza'],
  [/MC ?DONALD/i, "McDonald's"],
  [/CLAUDE\.AI|ANTHROPIC/i, 'Claude'],
  [/APPLE\.COM/i, 'Apple'],
  [/MICROSOFT/i, 'Microsoft'],
  [/SMILES/i, 'Smiles'],
  [/OPENAI|CHATGPT/i, 'ChatGPT'],
  [/UDEMY/i, 'Udemy'],
  [/COURSERA/i, 'Coursera'],
  [/IMP\.? ?SELLOS|IMPUESTO DE SELLOS/i, 'Impuesto de sellos'],
  [/PERCEP|\bIVA\b|IIBB|DB\.? ?RG|IMP\.? ?PAIS/i, 'Percepciones e impuestos'],
  [/COMISION|MANTENIMIENTO CUENTA|CARGO/i, 'Comisiones bancarias'],
];

/** "MERPAGO*PEDIDOSYA 8847  CAP" -> "PedidosYa". Determinístico y sin IA: se usa como clave de agrupación. */
export function normalizarComercio(descripcion: string): string {
  let s = descripcion.toUpperCase().replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3 && PREFIJOS.test(s); i++) s = s.replace(PREFIJOS, '');
  for (const [re, nombre] of ALIAS) if (re.test(s)) return nombre;
  s = s
    .replace(/\b(S\.?\s?A\.?|S\.?\s?R\.?\s?L\.?|SAS|SACIF|CAP(ITAL)?( FED)?|CABA|BS ?AS|ARG|AR)(?=\s|$|\.)\.?/g, ' ')
    .replace(/[#*]\s*\w*\d\w*/g, ' ') // códigos de terminal
    .replace(/\b\w*\d{4,}\w*\b/g, ' ') // códigos pegados al nombre (p. ej. un número de póliza)
    .replace(/[|_]+/g, ' ')
    .replace(/\b\d{3,}\b/g, ' ') // números de sucursal / comprobante
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return descripcion.trim();
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (w.length <= 2 && i > 0 ? w : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

const POR_COMERCIO: Record<string, Categoria> = {
  Netflix: 'Suscripciones',
  Spotify: 'Suscripciones',
  'Disney+': 'Suscripciones',
  'YouTube Premium': 'Suscripciones',
  Max: 'Suscripciones',
  'Prime Video': 'Suscripciones',
  Claude: 'Suscripciones',
  Apple: 'Suscripciones',
  Microsoft: 'Suscripciones',
  'Movistar Arena': 'Entretenimiento',
  Smiles: 'Viajes',
  ChatGPT: 'Suscripciones',
  PedidosYa: 'Delivery y restaurantes',
  Rappi: 'Delivery y restaurantes',
  'Uber Eats': 'Delivery y restaurantes',
  Starbucks: 'Delivery y restaurantes',
  Mostaza: 'Delivery y restaurantes',
  "McDonald's": 'Delivery y restaurantes',
  Uber: 'Transporte',
  Cabify: 'Transporte',
  DiDi: 'Transporte',
  SUBE: 'Transporte',
  Coto: 'Supermercado',
  Carrefour: 'Supermercado',
  Día: 'Supermercado',
  Jumbo: 'Supermercado',
  Disco: 'Supermercado',
  ChangoMás: 'Supermercado',
  Farmacity: 'Salud y bienestar',
  Edenor: 'Servicios del hogar',
  Edesur: 'Servicios del hogar',
  Metrogas: 'Servicios del hogar',
  Naturgy: 'Servicios del hogar',
  Telecentro: 'Servicios del hogar',
  AySA: 'Servicios del hogar',
  Personal: 'Servicios del hogar',
  Movistar: 'Servicios del hogar',
  Claro: 'Servicios del hogar',
  Frávega: 'Hogar y electrónica',
  Garbarino: 'Hogar y electrónica',
  'Aerolíneas Argentinas': 'Viajes',
  Despegar: 'Viajes',
  Udemy: 'Educación',
  Coursera: 'Educación',
  'Impuesto de sellos': 'Impuestos y comisiones',
  'Percepciones e impuestos': 'Impuestos y comisiones',
  'Comisiones bancarias': 'Impuestos y comisiones',
};

const POR_PALABRA: Array<[RegExp, Categoria]> = [
  [/SUPERMERC|AUTOSERVICIO|ALMACEN|VERDULER|CARNICER|DIETETICA|MAYORISTA/i, 'Supermercado'],
  [/RESTO|RESTAURANT|PARRILLA|PIZZ|CAFE|BAR\b|HELADER|BURGER|SUSHI|DELIVERY|RAPPI/i, 'Delivery y restaurantes'],
  [/COMBUSTIBLE|YPF|SHELL|AXION|PUMA ENERGY|PEAJE|ESTACIONAM|TAXI|REMIS|TREN|SUBTE/i, 'Transporte'],
  [/FARMACIA|OSDE|SWISS MEDICAL|GALENO|MEDIC|ODONTO|CLINICA|GIMNASIO|GYM|SPINNING|YOGA|PILATES/i, 'Salud y bienestar'],
  [/ZARA|H&M|ADIDAS|NIKE|PUMA\b|INDUMENT|ROPA|CALZADO|ZAPATER|PERFUMER|PELUQUER|ESTETICA|COSMET|DERM/i, 'Ropa y cuidado personal'],
  [/FERRETER|MUEBLE|SODIMAC|EASY|ELECTRO|BAZAR|PINTURER/i, 'Hogar y electrónica'],
  [/HOTEL|HOSTEL|AIRBNB|BOOKING|AEROL|FLYBONDI|JETSMART|LATAM|TURISMO/i, 'Viajes'],
  [/UNIVERSIDAD|COLEGIO|INSTITUTO|CURSO|LIBRER/i, 'Educación'],
  [/CINE|TEATRO|TICKET|ENTRADA|STEAM|PLAYSTATION|XBOX|NINTENDO/i, 'Entretenimiento'],
  // Pagar la tarjeta o mover plata entre cuentas propias no es gasto: los consumos ya vienen en el resumen de la tarjeta.
  [/PAGO DE RESUMEN|PAGO (DE )?TARJETA|PAGO TC\b|PAGO (VISA|MASTER|AMEX)|INGRESO DE DINERO|RETIRO DE DINERO|EXTRACCION|TRASPASO|DEBIN|COMPRA DE MONEDA EXTRANJERA|COMPRA (DE )?D[OÓ]LARES/i, 'Transferencias'],
  [/RECARGA DE TRANSP|RECARGA SUBE/i, 'Transporte'],
  [/SEGURO CAJERO/i, 'Impuestos y comisiones'],
  [/SUELDO|HABERES|HONORARIOS|ACREDITACION|AGUINALDO|RENDIMIENTO|INTERESES GANADOS|PLAZO FIJO/i, 'Ingresos'],
  [/DEVOLUCI[OÓ]N|REINTEGRO|CONTRACARGO/i, 'Ingresos'],
  [/TRANSFERENCIA|TRANSF\b/i, 'Transferencias'],
];

/** Reglas fijas del proyecto (sin IA). Devuelve undefined si no hay certeza. */
export function categoriaPorReglas(comercio: string, descripcion: string, tipo: 'gasto' | 'ingreso'): Categoria | undefined {
  if (POR_COMERCIO[comercio]) return POR_COMERCIO[comercio];
  const texto = `${comercio} ${descripcion}`;
  for (const [re, cat] of POR_PALABRA) if (re.test(texto)) return cat;
  if (tipo === 'ingreso') return 'Ingresos';
  return undefined;
}
