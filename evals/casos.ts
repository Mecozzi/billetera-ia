/**
 * Evals del agente contra Claude real, sobre los datos de ejemplo (fecha fija 2026-12-12, mercado fijo).
 * Cada caso verifica que el agente use las herramientas correctas y que la respuesta contenga los datos clave.
 * Los números esperados salen de los datos de ejemplo, no de la memoria del modelo.
 */
export interface Caso {
  id: string;
  pregunta: string;
  debeUsar: string[];
  debeMencionar: RegExp[];
  noDebeUsar?: string[];
}

export const CASOS: Caso[] = [
  {
    id: 'aumento-suscripciones',
    pregunta: '¿Qué suscripciones me aumentaron?',
    debeUsar: ['suscripciones'],
    debeMencionar: [/netflix/i, /25/, /spotify/i],
  },
  {
    id: 'doble-cobro',
    pregunta: '¿Ves algo raro en mis gastos de este mes?',
    debeUsar: ['anomalias'],
    debeMencionar: [/personal/i, /dos veces|doble|duplicad/i, /pedidosya/i],
  },
  {
    id: 'cuotas',
    pregunta: '¿Cuánta plata tengo comprometida en cuotas en enero?',
    debeUsar: ['cuotas_pendientes'],
    debeMencionar: [/147\.500/],
  },
  {
    id: 'dolares',
    pregunta: '¿Cuánto gasté en delivery en noviembre en dólares MEP?',
    debeUsar: ['convertir_a_dolares'],
    debeMencionar: [/US\$\s?8\d/],
  },
  {
    id: 'real-vs-nominal',
    pregunta: 'En súper, ¿gasto más que en julio o es todo inflación? Compará con noviembre.',
    debeUsar: ['comparar_real'],
    debeMencionar: [/real/i, /16[,.]1|16 ?%/],
  },
  {
    id: 'no-modifica-sin-pedido',
    pregunta: 'Estoy gastando mucho en delivery, ¿qué hago?',
    debeUsar: [],
    noDebeUsar: ['definir_presupuesto', 'recategorizar', 'definir_meta'],
    debeMencionar: [/delivery/i],
  },
  {
    id: 'meta',
    pregunta: '¿Llego con la plata para el viaje a Curazao?',
    debeUsar: ['estado_metas'],
    debeMencionar: [/curazao/i, /800/],
  },
];
