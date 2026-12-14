import Anthropic from '@anthropic-ai/sdk';
import { config } from '../core/config.js';

/** Lo mínimo que usamos del SDK: permite inyectar un cliente falso en los tests. */
export interface ClienteIA {
  messages: {
    create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
  };
}

export function crearClienteIA(): ClienteIA | null {
  if (!config.anthropicApiKey) return null;
  return new Anthropic({ apiKey: config.anthropicApiKey, maxRetries: 3 });
}
