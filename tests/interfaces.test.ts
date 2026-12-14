import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { crearAPI } from '../src/interfaces/api.js';
import { crearServidorMCP } from '../src/interfaces/mcp.js';
import { reporteMensual } from '../src/agente/reporte.js';
import { appConDatos, clienteFalso, texto } from './helpers.js';

const JSON_H = { 'content-type': 'application/json' };

describe('API REST', () => {
  it('sirve el resumen, la evolución real y las suscripciones', async () => {
    const api = crearAPI(await appConDatos(), { permitirSinClave: true });
    const resumen = await (await api.request('/resumen?mes=2026-11')).json();
    expect(resumen.mes).toBe('2026-11');
    const evol = await (await api.request('/evolucion?meses=3')).json();
    expect(evol.map((e: { mes: string }) => e.mes)).toEqual(['2026-09', '2026-10', '2026-11']); // sin el mes en curso
    expect(evol[0].gastosEnPesosDeHoy).toBeGreaterThan(evol[0].gastos);
    expect((await api.request('/suscripciones')).status).toBe(200);
  });

  it('importa un CSV subido y es idempotente', async () => {
    const api = crearAPI(await appConDatos(), { permitirSinClave: true });
    const subir = () => {
      const fd = new FormData();
      fd.append('archivo', new File(['Fecha;Detalle;Importe\n10/12/2026;OPTICA LUX;-50.000,00\n'], 'banco.csv'));
      return api.request('http://localhost/importar', { method: 'POST', body: fd, headers: { origin: 'http://localhost' } });
    };
    expect(await (await subir()).json()).toMatchObject({ insertados: 1, duplicados: 0 });
    expect(await (await subir()).json()).toMatchObject({ insertados: 0, duplicados: 1 });
  });

  it('el chat responde 503 sin API key y funciona con cliente', async () => {
    expect((await crearAPI(await appConDatos(), { permitirSinClave: true }).request('/chat', { method: 'POST', body: JSON.stringify({ mensaje: 'hola' }), headers: JSON_H })).status).toBe(503);
    const { cliente } = clienteFalso([{ stop: 'end_turn', content: [texto('¡Hola!')] }]);
    const r = await crearAPI(await appConDatos(cliente), { permitirSinClave: true }).request('/chat', { method: 'POST', body: JSON.stringify({ mensaje: 'hola' }), headers: JSON_H });
    expect((await r.json()).texto).toBe('¡Hola!');
  });

  it('valida la recategorización', async () => {
    const api = crearAPI(await appConDatos(), { permitirSinClave: true });
    const r = await api.request('/comercios/Coto/categoria', { method: 'PATCH', body: JSON.stringify({ categoria: 'Cualquiera' }), headers: JSON_H });
    expect(r.status).toBe(400);
  });
});

describe('servidor MCP', () => {
  it('expone las herramientas y responde llamadas', async () => {
    const app = await appConDatos();
    const servidor = crearServidorMCP(app);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const cliente = new Client({ name: 'test', version: '1.0.0' });
    await Promise.all([servidor.connect(a), cliente.connect(b)]);
    const { tools } = await cliente.listTools();
    expect(tools.map((t) => t.name)).toContain('suscripciones');
    expect(tools.find((t) => t.name === 'recategorizar')?.annotations?.readOnlyHint).toBe(false);
    const r = await cliente.callTool({ name: 'cuotas_pendientes', arguments: {} });
    expect(JSON.stringify(r.content)).toContain('Frávega');
  });
});

describe('reporte mensual', () => {
  it('sin IA arma un reporte determinístico con aumentos y alertas', async () => {
    const r = await reporteMensual(await appConDatos(), '2026-12');
    expect(r).toMatch(/Resumen de 2026-12/);
    expect(r).toMatch(/Personal te cobró/);
  });
});
