import { z } from 'zod';
import type Anthropic from '@anthropic-ai/sdk';
import type { ClienteIA } from '../agente/cliente.js';
import { config } from './config.js';
import { CATEGORIAS, type Categoria } from './tipos.js';
import { categoriaPorReglas } from './comercios.js';
import { actualizarCategoria, buscarRegla, guardarRegla, type DB } from './db.js';

export interface ResultadoCategorizacion {
  total: number;
  porOrigen: Record<'aprendido' | 'regla' | 'ia' | 'sin_clasificar', number>;
}

interface Pendiente {
  id: number;
  comercio: string;
  descripcion: string;
  tipo: 'gasto' | 'ingreso';
}

const RespuestaIA = z.object({
  clasificaciones: z.array(z.object({ comercio: z.string(), categoria: z.enum(CATEGORIAS) })),
});

/**
 * Categoriza en cascada, de lo más barato y confiable a lo más caro:
 * 1) lo que el usuario corrigió antes, 2) reglas fijas, 3) Claude (una sola llamada por lote, por comercio único), 4) "Otros".
 * Lo que resuelve la IA se guarda como regla: el mismo comercio no se vuelve a consultar.
 */
export async function categorizarPendientes(db: DB, ia: ClienteIA | null): Promise<ResultadoCategorizacion> {
  const pendientes = db
    .prepare("SELECT id, comercio, descripcion, tipo FROM movimientos WHERE categorizado_por = 'sin_clasificar'")
    .all() as Pendiente[];
  const res: ResultadoCategorizacion = {
    total: pendientes.length,
    porOrigen: { aprendido: 0, regla: 0, ia: 0, sin_clasificar: 0 },
  };
  const sinResolver: Pendiente[] = [];

  db.transaction(() => {
    for (const p of pendientes) {
      const aprendida = buscarRegla(db, p.comercio);
      if (aprendida) {
        actualizarCategoria(db, p.id, aprendida.categoria, 'aprendido');
        res.porOrigen.aprendido++;
        continue;
      }
      const porRegla = categoriaPorReglas(p.comercio, p.descripcion, p.tipo);
      if (porRegla) {
        actualizarCategoria(db, p.id, porRegla, 'regla');
        res.porOrigen.regla++;
        continue;
      }
      sinResolver.push(p);
    }
  })();

  if (sinResolver.length === 0) return res;

  const porIA = ia ? await clasificarConIA(ia, sinResolver) : new Map<string, Categoria>();
  db.transaction(() => {
    for (const p of sinResolver) {
      const cat = porIA.get(p.comercio);
      if (cat) {
        actualizarCategoria(db, p.id, cat, 'ia');
        guardarRegla(db, p.comercio, cat, 'ia');
        res.porOrigen.ia++;
      } else {
        actualizarCategoria(db, p.id, 'Otros', 'sin_clasificar');
        res.porOrigen.sin_clasificar++;
      }
    }
  })();
  return res;
}

async function clasificarConIA(ia: ClienteIA, pendientes: Pendiente[]): Promise<Map<string, Categoria>> {
  const unicos = new Map<string, string>();
  for (const p of pendientes) if (!unicos.has(p.comercio)) unicos.set(p.comercio, p.descripcion);
  const lista = [...unicos].map(([comercio, desc]) => `- ${comercio} (descripción original: "${desc}")`).join('\n');

  const herramienta: Anthropic.Tool = {
    name: 'clasificar',
    description: 'Devuelve la categoría de cada comercio.',
    input_schema: z.toJSONSchema(RespuestaIA) as Anthropic.Tool.InputSchema,
  };
  try {
    const r = await ia.messages.create({
      model: config.modelo,
      max_tokens: 2000,
      tools: [herramienta],
      tool_choice: { type: 'tool', name: 'clasificar' },
      messages: [
        {
          role: 'user',
          content: `Clasificá estos comercios de un resumen bancario argentino en una de las categorías permitidas. Si no tenés certeza razonable, usá "Otros".\n\n${lista}`,
        },
      ],
    });
    const bloque = r.content.find((b) => b.type === 'tool_use');
    if (!bloque || bloque.type !== 'tool_use') return new Map();
    const parsed = RespuestaIA.safeParse(bloque.input);
    if (!parsed.success) return new Map();
    return new Map(
      parsed.data.clasificaciones.filter((c) => unicos.has(c.comercio) && c.categoria !== 'Otros').map((c) => [c.comercio, c.categoria]),
    );
  } catch (e) {
    console.warn('[categorizador] Falló la IA, se usa "Otros":', (e as Error).message);
    return new Map();
  }
}

/** Corrección del usuario: actualiza el movimiento, todos los del mismo comercio y aprende para el futuro. */
export function recategorizarComercio(db: DB, comercio: string, categoria: Categoria): number {
  guardarRegla(db, comercio, categoria, 'usuario');
  const r = db
    .prepare("UPDATE movimientos SET categoria = ?, categorizado_por = 'usuario' WHERE comercio = ? COLLATE NOCASE")
    .run(categoria, comercio);
  return r.changes;
}
