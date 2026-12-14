import { abrirDB, type DB } from './core/db.js';
import { config, hoy } from './core/config.js';
import { crearClienteIA, type ClienteIA } from './agente/cliente.js';
import { AccionesPendientes, Agente, Sesiones } from './agente/agente.js';
import type { Contexto } from './agente/herramientas.js';
import { MercadoAPI, type DatosMercado } from './externos/mercado.js';

/** Composición de dependencias compartida por la API web, el bot de Telegram, el servidor MCP y el CLI. */
export interface App {
  db: DB;
  ia: ClienteIA | null;
  ctx: Contexto;
  agente: Agente | null;
  sesiones: Sesiones;
  pendientes: AccionesPendientes;
}

export function crearApp(opciones: { db?: DB; ia?: ClienteIA | null; mercado?: DatosMercado; hoy?: () => string } = {}): App {
  const db = opciones.db ?? abrirDB(config.dbPath, config.dbKey || undefined);
  const ia = opciones.ia === undefined ? crearClienteIA() : opciones.ia;
  const ctx: Contexto = { db, mercado: opciones.mercado ?? new MercadoAPI(db), hoy: opciones.hoy ?? hoy };
  return { db, ia, ctx, agente: ia ? new Agente(ia, ctx) : null, sesiones: new Sesiones(), pendientes: new AccionesPendientes() };
}
