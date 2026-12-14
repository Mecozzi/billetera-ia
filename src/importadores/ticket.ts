import { z } from 'zod';
import type Anthropic from '@anthropic-ai/sdk';
import type { ClienteIA } from '../agente/cliente.js';
import { config } from '../core/config.js';
import type { MovimientoNuevo } from '../core/tipos.js';

const Ticket = z.object({
  es_comprobante: z.boolean().describe('false si la imagen no es un ticket, factura o comprobante de pago'),
  comercio: z.string(),
  fecha: z.string().describe('YYYY-MM-DD'),
  total: z.number().positive(),
  moneda: z.enum(['ARS', 'USD']),
});

/** Foto de un ticket o comprobante (por ejemplo, mandada al bot de Telegram) -> movimiento, usando la visión de Claude. */
export async function leerTicket(
  ia: ClienteIA,
  imagenBase64: string,
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp',
): Promise<MovimientoNuevo | null> {
  const r = await ia.messages.create({
    model: config.modelo,
    max_tokens: 500,
    tools: [
      {
        name: 'registrar_ticket',
        description: 'Datos del comprobante',
        input_schema: z.toJSONSchema(Ticket) as Anthropic.Tool.InputSchema,
      },
    ],
    tool_choice: { type: 'tool', name: 'registrar_ticket' },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: imagenBase64 } },
          { type: 'text', text: 'Extraé comercio, fecha y TOTAL pagado de este comprobante argentino.' },
        ],
      },
    ],
  });
  const b = r.content.find((c) => c.type === 'tool_use');
  if (!b || b.type !== 'tool_use') return null;
  const t = Ticket.safeParse(b.input);
  if (!t.success || !t.data.es_comprobante) return null;
  return {
    fecha: t.data.fecha,
    descripcion: t.data.comercio,
    monto: t.data.total,
    moneda: t.data.moneda,
    tipo: 'gasto',
    origen: 'ticket',
  };
}
