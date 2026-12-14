import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { crearApp } from '../app.js';
import { HERRAMIENTAS, ejecutarHerramienta } from '../agente/herramientas.js';

/**
 * Servidor MCP: expone las mismas herramientas del agente para usarlas desde Claude Desktop,
 * Claude Code o Cursor ("¿cuánto gasté en súper este mes?" directo desde el chat de Claude).
 */
export function crearServidorMCP(app = crearApp({ ia: null })) {
  const servidor = new McpServer({ name: 'billetera-ia', version: '1.0.0' });
  for (const h of HERRAMIENTAS) {
    servidor.registerTool(
      h.nombre,
      {
        description: h.descripcion,
        inputSchema: h.esquema.shape,
        annotations: { readOnlyHint: !h.escribe, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (input: unknown) => {
        const r = await ejecutarHerramienta(h.nombre, input, app.ctx);
        return { isError: !r.ok, content: [{ type: 'text' as const, text: typeof r.resultado === 'string' ? r.resultado : JSON.stringify(r.resultado, null, 2) }] };
      },
    );
  }
  return servidor;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await crearServidorMCP().connect(new StdioServerTransport());
}
