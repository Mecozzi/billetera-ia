import { describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { Agente } from '../src/agente/agente.js';
import { HERRAMIENTAS, definicionesAnthropic, ejecutarHerramienta } from '../src/agente/herramientas.js';
import { appConDatos, clienteFalso, texto, usoHerramienta } from './helpers.js';

describe('herramientas', () => {
  it('todas tienen un JSON Schema válido para la API', () => {
    for (const d of definicionesAnthropic()) {
      expect(d.input_schema.type).toBe('object');
      expect(d.description!.length).toBeGreaterThan(20);
    }
    expect(new Set(HERRAMIENTAS.map((h) => h.nombre)).size).toBe(HERRAMIENTAS.length);
  });

  it('valida la entrada y devuelve el error como texto para que el modelo se corrija', async () => {
    const app = await appConDatos();
    const r = await ejecutarHerramienta('resumen_mes', { mes: 'noviembre' }, app.ctx);
    expect(r.ok).toBe(false);
    expect(String(r.resultado)).toMatch(/Parámetros inválidos/);
  });
});

describe('loop agéntico', () => {
  it('ejecuta herramientas en paralelo, devuelve resultados y termina con texto', async () => {
    const { cliente, llamadas } = clienteFalso([
      {
        stop: 'tool_use',
        content: [
          texto('Busco los datos.'),
          usoHerramienta('a', 'suscripciones', {}),
          usoHerramienta('b', 'comparar_real', { mes_a: '2026-10', mes_b: '2026-11' }),
        ],
      },
      { stop: 'end_turn', content: [texto('Netflix aumentó 25%.')] },
    ]);
    const app = await appConDatos(cliente);
    const agente = new Agente(cliente, app.ctx);
    const r = await agente.responder('¿Qué aumentó?');

    expect(r.texto).toBe('Netflix aumentó 25%.');
    expect(r.pasos.map((p) => p.herramienta).sort()).toEqual(['comparar_real', 'suscripciones']);
    expect(r.pasos.every((p) => p.ok)).toBe(true);
    expect(r.uso).toEqual({ entrada: 200, salida: 40, cacheLeida: 160 });

    const segunda = llamadas[1].messages.at(-1)!;
    const resultados = segunda.content as Anthropic.ToolResultBlockParam[];
    expect(resultados.map((x) => x.tool_use_id)).toEqual(['a', 'b']);
    expect(String(resultados[0].content)).toContain('Netflix');
    // Cache de prompt en sistema y herramientas
    expect(llamadas[0].tools!.at(-1)).toHaveProperty('cache_control');
  });

  it('marca como error una llamada inválida y deja que el modelo reintente', async () => {
    const { cliente, llamadas } = clienteFalso([
      { stop: 'tool_use', content: [usoHerramienta('x', 'herramienta_que_no_existe', {})] },
      { stop: 'end_turn', content: [texto('Perdón, reintento.')] },
    ]);
    const app = await appConDatos(cliente);
    const r = await new Agente(cliente, app.ctx).responder('hola');
    expect(r.pasos[0].ok).toBe(false);
    const res = (llamadas[1].messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0];
    expect(res.is_error).toBe(true);
  });

  it('corta si el modelo entra en un loop de herramientas', async () => {
    const respuestas = Array.from({ length: 3 }, (_, i) => ({ stop: 'tool_use' as const, content: [usoHerramienta(`t${i}`, 'contexto_datos', {})] }));
    const { cliente } = clienteFalso(respuestas);
    const app = await appConDatos(cliente);
    const r = await new Agente(cliente, app.ctx, { maxIteraciones: 3 }).responder('?');
    expect(r.cortadoPorLimite).toBe(true);
    expect(r.pasos).toHaveLength(3);
  });

  it('pasa el historial de la sesión', async () => {
    const { cliente, llamadas } = clienteFalso([{ stop: 'end_turn', content: [texto('ok')] }]);
    const app = await appConDatos(cliente);
    app.sesiones.agregar('s', '¿y en delivery?', 'Gastaste $ 100.');
    await new Agente(cliente, app.ctx).responder('¿y el mes anterior?', app.sesiones.historial('s'));
    expect(llamadas[0].messages).toHaveLength(3);
  });
});
