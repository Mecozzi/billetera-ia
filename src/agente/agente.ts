import type Anthropic from '@anthropic-ai/sdk';
import { config } from '../core/config.js';
import type { ClienteIA } from './cliente.js';
import { randomUUID } from 'node:crypto';
import { type Contexto, definicionesAnthropic, ejecutarHerramienta, porNombre } from './herramientas.js';
import { promptSistema } from './prompt.js';

export interface Paso {
  herramienta: string;
  input: unknown;
  ok: boolean;
  ms: number;
}

/** Acción que modifica datos y que el agente propuso: no se ejecuta hasta que la persona la confirma. */
export interface AccionPendiente {
  id: string;
  herramienta: string;
  input: unknown;
}

export interface Respuesta {
  texto: string;
  pasos: Paso[];
  pendientes: AccionPendiente[];
  uso: { entrada: number; salida: number; cacheLeida: number };
  cortadoPorLimite: boolean;
}

export interface Turno {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Loop agéntico: Claude decide qué herramientas usar, el código las ejecuta (validando con zod)
 * y le devuelve los resultados, hasta que responde en texto o se llega al límite de pasos.
 */
export class Agente {
  private herramientas = definicionesAnthropic();

  constructor(
    private ia: ClienteIA,
    private ctx: Contexto,
    private opciones: { maxIteraciones?: number; modelo?: string; confirmarEscrituras?: boolean } = {},
  ) {
    // Cache de prompt: las definiciones de herramientas y el sistema se reutilizan entre turnos.
    const ultima = this.herramientas[this.herramientas.length - 1];
    this.herramientas[this.herramientas.length - 1] = { ...ultima, cache_control: { type: 'ephemeral' } };
  }

  async responder(mensaje: string, historial: Turno[] = []): Promise<Respuesta> {
    const maxIter = this.opciones.maxIteraciones ?? 8;
    const mensajes: Anthropic.MessageParam[] = [...historial, { role: 'user', content: mensaje }];
    const pasos: Paso[] = [];
    const pendientes: AccionPendiente[] = [];
    const confirmar = this.opciones.confirmarEscrituras ?? true;
    const uso = { entrada: 0, salida: 0, cacheLeida: 0 };

    for (let i = 0; i < maxIter; i++) {
      const r = await this.ia.messages.create({
        model: this.opciones.modelo ?? config.modelo,
        max_tokens: 1500,
        system: [{ type: 'text', text: promptSistema(this.ctx.hoy()), cache_control: { type: 'ephemeral' } }],
        tools: this.herramientas,
        messages: mensajes,
      });
      uso.entrada += r.usage.input_tokens;
      uso.salida += r.usage.output_tokens;
      uso.cacheLeida += r.usage.cache_read_input_tokens ?? 0;
      mensajes.push({ role: 'assistant', content: r.content });

      const llamadas = r.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
      if (r.stop_reason !== 'tool_use' || llamadas.length === 0) {
        const texto = r.content
          .filter((b): b is Anthropic.TextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim();
        return { texto: texto || 'No encontré una respuesta.', pasos, pendientes, uso, cortadoPorLimite: false };
      }

      // Las herramientas son de solo lectura o idempotentes: se ejecutan en paralelo.
      const resultados = await Promise.all(
        llamadas.map(async (ll) => {
          const t0 = performance.now();
          const h = porNombre.get(ll.name);
          // Humano en el loop: lo que escribe datos se valida pero NO se ejecuta; queda como propuesta.
          // Así, ni un error del modelo ni un texto malicioso dentro de un resumen pueden cambiar datos solos.
          if (h?.escribe && confirmar) {
            const valido = h.esquema.safeParse(ll.input ?? {});
            if (valido.success) pendientes.push({ id: randomUUID(), herramienta: ll.name, input: valido.data });
            pasos.push({ herramienta: ll.name, input: ll.input, ok: valido.success, ms: 0 });
            return {
              type: 'tool_result' as const,
              tool_use_id: ll.id,
              is_error: !valido.success,
              content: valido.success
                ? 'PENDIENTE DE CONFIRMACIÓN: todavía no se ejecutó. La persona va a ver un botón para confirmarlo. Contale en una línea qué se va a hacer.'
                : `Parámetros inválidos: ${valido.error.message}`,
            };
          }
          const { ok, resultado } = await ejecutarHerramienta(ll.name, ll.input, this.ctx);
          pasos.push({ herramienta: ll.name, input: ll.input, ok, ms: Math.round(performance.now() - t0) });
          return {
            type: 'tool_result' as const,
            tool_use_id: ll.id,
            is_error: !ok,
            content: typeof resultado === 'string' ? resultado : JSON.stringify(resultado),
          };
        }),
      );
      mensajes.push({ role: 'user', content: resultados });
    }
    return {
      texto: 'Necesité demasiados pasos para responder eso. ¿Podés hacer la pregunta más concreta?',
      pasos,
      pendientes,
      uso,
      cortadoPorLimite: true,
    };
  }
}

/** Memoria de conversación por sesión (chat de Telegram o pestaña web). Guarda solo los turnos de texto. */
export class Sesiones {
  private datos = new Map<string, { turnos: Turno[]; usado: number }>();
  constructor(private maxTurnos = 12, private ttlMs = 60 * 60 * 1000) {}

  historial(id: string): Turno[] {
    const s = this.datos.get(id);
    if (!s || Date.now() - s.usado > this.ttlMs) return [];
    return s.turnos;
  }

  agregar(id: string, pregunta: string, respuesta: string) {
    const turnos = [...this.historial(id), { role: 'user' as const, content: pregunta }, { role: 'assistant' as const, content: respuesta }];
    this.datos.set(id, { turnos: turnos.slice(-this.maxTurnos), usado: Date.now() });
  }

  limpiar(id: string) {
    this.datos.delete(id);
  }
}

/** Acciones propuestas por el agente, atadas a la sesión que las pidió y con vencimiento. */
export class AccionesPendientes {
  private datos = new Map<string, AccionPendiente & { sesion: string; vence: number }>();
  constructor(private ttlMs = 10 * 60 * 1000) {}

  registrar(sesion: string, acciones: AccionPendiente[]) {
    for (const a of acciones) this.datos.set(a.id, { ...a, sesion, vence: Date.now() + this.ttlMs });
  }

  /** Devuelve y elimina la acción (se puede confirmar una sola vez). */
  tomar(id: string, sesion: string): AccionPendiente | null {
    const a = this.datos.get(id);
    if (!a || a.sesion !== sesion || a.vence < Date.now()) return null;
    this.datos.delete(id);
    return a;
  }
}
