import type Anthropic from '@anthropic-ai/sdk';
import { abrirDB } from '../src/core/db.js';
import { crearApp } from '../src/app.js';
import { guardarYCategorizar } from '../src/importadores/index.js';
import { MercadoFijo } from '../src/externos/mercado.js';
import { generarMovimientosEjemplo } from '../scripts/generar-ejemplo.js';
import type { ClienteIA } from '../src/agente/cliente.js';

export const HOY = '2026-12-12';

export async function appConDatos(ia: ClienteIA | null = null) {
  const db = abrirDB(':memory:');
  await guardarYCategorizar(db, null, 'ejemplo', generarMovimientosEjemplo(HOY));
  return crearApp({ db, ia, mercado: new MercadoFijo(), hoy: () => HOY });
}

type Bloque = Anthropic.ContentBlock;
export const texto = (t: string): Bloque => ({ type: 'text', text: t, citations: null }) as Bloque;
export const usoHerramienta = (id: string, name: string, input: unknown): Bloque => ({ type: 'tool_use', id, name, input }) as Bloque;

/** Cliente de Claude guionado: devuelve las respuestas en orden y registra lo que se le pidió. */
export function clienteFalso(respuestas: Array<{ content: Bloque[]; stop: Anthropic.StopReason }>) {
  const llamadas: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const cliente: ClienteIA = {
    messages: {
      async create(params) {
        llamadas.push(structuredClone(params));
        const r = respuestas.shift();
        if (!r) throw new Error('El cliente falso se quedó sin respuestas');
        return {
          id: 'msg',
          type: 'message',
          role: 'assistant',
          model: 'falso',
          content: r.content,
          stop_reason: r.stop,
          stop_sequence: null,
          usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 80 },
        } as Anthropic.Message;
      },
    },
  };
  return { cliente, llamadas };
}
