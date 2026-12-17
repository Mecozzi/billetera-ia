import Database from 'better-sqlite3-multiple-ciphers';
import { createHash, randomUUID } from 'node:crypto';
import type { Categoria, Movimiento, MovimientoNuevo, OrigenCategoria } from './tipos.js';
import { normalizarComercio } from './comercios.js';
import { redactar } from '../seguridad/redactar.js';

export type DB = Database.Database;

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS movimientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  comercio TEXT NOT NULL,
  monto REAL NOT NULL CHECK (monto >= 0),
  moneda TEXT NOT NULL DEFAULT 'ARS',
  tipo TEXT NOT NULL CHECK (tipo IN ('gasto','ingreso')),
  categoria TEXT NOT NULL DEFAULT 'Otros',
  categorizado_por TEXT NOT NULL DEFAULT 'sin_clasificar',
  cuota_actual INTEGER,
  cuotas_total INTEGER,
  origen TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mov_fecha ON movimientos(fecha);
CREATE INDEX IF NOT EXISTS idx_mov_comercio ON movimientos(comercio);
CREATE INDEX IF NOT EXISTS idx_mov_categoria ON movimientos(categoria);

-- Memoria del categorizador: lo que el usuario corrigió o la IA ya resolvió no se vuelve a preguntar.
CREATE TABLE IF NOT EXISTS reglas_comercio (
  comercio TEXT PRIMARY KEY,
  categoria TEXT NOT NULL,
  origen TEXT NOT NULL CHECK (origen IN ('usuario','ia')),
  actualizado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS presupuestos (
  categoria TEXT PRIMARY KEY,
  monto_mensual REAL NOT NULL CHECK (monto_mensual > 0)
);

CREATE TABLE IF NOT EXISTS metas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL UNIQUE,
  objetivo_usd REAL NOT NULL CHECK (objetivo_usd > 0),
  ahorrado_usd REAL NOT NULL DEFAULT 0,
  fecha_objetivo TEXT NOT NULL
);

-- Registro de auditoría: quién hizo qué y cuándo (logins, importaciones, cambios, exportaciones).
CREATE TABLE IF NOT EXISTS auditoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT NOT NULL DEFAULT (datetime('now')),
  evento TEXT NOT NULL,
  detalle TEXT,
  origen TEXT
);

CREATE TABLE IF NOT EXISTS ajustes (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sesiones_web (
  token_hash TEXT PRIMARY KEY,
  creada_en INTEGER NOT NULL,
  expira_en INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cache_externa (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL,
  guardado_en INTEGER NOT NULL
);
`;

/**
 * Abre la base. Con `clave`, el archivo completo queda cifrado (SQLCipher, AES-256):
 * sin la clave es ilegible, incluso copiando el archivo o un backup.
 */
export function abrirDB(ruta: string, clave?: string): DB {
  const db = new Database(ruta);
  if (clave) {
    db.pragma(`cipher='sqlcipher'`);
    db.pragma(`key='${clave.replace(/'/g, "''")}'`);
    try {
      db.prepare('SELECT count(*) FROM sqlite_master').get();
    } catch {
      db.close();
      throw new Error('No se pudo abrir la base: la clave de cifrado (DB_ENCRYPTION_KEY) es incorrecta o la base no está cifrada.');
    }
  }
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(ESQUEMA);
  return db;
}

/** Hash determinístico: reimportar el mismo resumen no duplica movimientos. */
export function hashMovimiento(m: MovimientoNuevo, ocurrencia = 0): string {
  return createHash('sha256')
    .update([m.fecha, m.descripcion.trim().toUpperCase(), m.monto.toFixed(2), m.moneda, m.tipo, m.cuotaActual ?? '', ocurrencia].join('|'))
    .digest('hex')
    .slice(0, 32);
}

interface FilaMovimiento {
  id: number;
  fecha: string;
  descripcion: string;
  comercio: string;
  monto: number;
  moneda: 'ARS' | 'USD';
  tipo: 'gasto' | 'ingreso';
  categoria: Categoria;
  categorizado_por: OrigenCategoria;
  cuota_actual: number | null;
  cuotas_total: number | null;
  origen: string;
}

export const aMovimiento = (f: FilaMovimiento): Movimiento => ({
  id: f.id,
  fecha: f.fecha,
  descripcion: f.descripcion,
  comercio: f.comercio,
  monto: f.monto,
  moneda: f.moneda,
  tipo: f.tipo,
  categoria: f.categoria,
  categorizadoPor: f.categorizado_por,
  cuotaActual: f.cuota_actual,
  cuotasTotal: f.cuotas_total,
  origen: f.origen,
});

export interface ResultadoInsercion {
  insertados: number;
  duplicados: number;
  ids: number[];
}

export function insertarMovimientos(db: DB, movs: MovimientoNuevo[]): ResultadoInsercion {
  const stmt = db.prepare(`INSERT OR IGNORE INTO movimientos
    (fecha, descripcion, comercio, monto, moneda, tipo, categoria, categorizado_por, cuota_actual, cuotas_total, origen, hash)
    VALUES (@fecha, @descripcion, @comercio, @monto, @moneda, @tipo, @categoria, @categorizadoPor, @cuotaActual, @cuotasTotal, @origen, @hash)`);
  const res: ResultadoInsercion = { insertados: 0, duplicados: 0, ids: [] };
  const vistos = new Map<string, number>();
  db.transaction(() => {
    for (const m of movs) {
      // Dos compras idénticas el mismo día dentro del mismo archivo son legítimas: se distinguen por ocurrencia.
      const base = hashMovimiento(m);
      const ocurrencia = vistos.get(base) ?? 0;
      vistos.set(base, ocurrencia + 1);
      const r = stmt.run({
        ...m,
        descripcion: redactar(m.descripcion),
        categoria: m.categoria ?? 'Otros',
        categorizadoPor: m.categoria ? 'usuario' : 'sin_clasificar',
        cuotaActual: m.cuotaActual ?? null,
        cuotasTotal: m.cuotasTotal ?? null,
        comercio: normalizarComercio(redactar(m.descripcion)),
        hash: m.manual ? `manual-${randomUUID()}` : hashMovimiento(m, ocurrencia),
      });
      if (r.changes > 0) {
        res.insertados++;
        res.ids.push(Number(r.lastInsertRowid));
      } else res.duplicados++;
    }
  })();
  return res;
}

export interface FiltroMovimientos {
  desde?: string;
  hasta?: string;
  categoria?: string;
  comercio?: string;
  texto?: string;
  tipo?: 'gasto' | 'ingreso';
  montoMin?: number;
  montoMax?: number;
  limite?: number;
}

export function listarMovimientos(db: DB, f: FiltroMovimientos = {}): Movimiento[] {
  const where: string[] = [];
  const p: Record<string, unknown> = {};
  if (f.desde) (where.push('fecha >= @desde'), (p.desde = f.desde));
  if (f.hasta) (where.push('fecha <= @hasta'), (p.hasta = f.hasta));
  if (f.categoria) (where.push('categoria = @categoria COLLATE NOCASE'), (p.categoria = f.categoria));
  if (f.comercio) (where.push('comercio LIKE @comercio'), (p.comercio = `%${f.comercio}%`));
  if (f.texto) (where.push('(descripcion LIKE @texto OR comercio LIKE @texto)'), (p.texto = `%${f.texto}%`));
  if (f.tipo) (where.push('tipo = @tipo'), (p.tipo = f.tipo));
  if (f.montoMin !== undefined) (where.push('monto >= @min'), (p.min = f.montoMin));
  if (f.montoMax !== undefined) (where.push('monto <= @max'), (p.max = f.montoMax));
  const sql = `SELECT * FROM movimientos ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY fecha DESC, id DESC ${f.limite ? 'LIMIT ' + Math.floor(f.limite) : ''}`;
  return (db.prepare(sql).all(p) as FilaMovimiento[]).map(aMovimiento);
}

export interface CambiosMovimiento {
  fecha?: string;
  descripcion?: string;
  monto?: number;
  tipo?: 'gasto' | 'ingreso';
  categoria?: Categoria;
}

/** Edita un movimiento. Si cambia la categoría, queda marcada como elegida por el usuario (la IA no la pisa). */
export function editarMovimiento(db: DB, id: number, c: CambiosMovimiento): Movimiento | undefined {
  const sets: string[] = [];
  const p: Record<string, unknown> = { id };
  if (c.fecha !== undefined) (sets.push('fecha = @fecha'), (p.fecha = c.fecha));
  if (c.monto !== undefined) (sets.push('monto = @monto'), (p.monto = c.monto));
  if (c.tipo !== undefined) (sets.push('tipo = @tipo'), (p.tipo = c.tipo));
  if (c.descripcion !== undefined) {
    const desc = redactar(c.descripcion);
    sets.push('descripcion = @descripcion', 'comercio = @comercio');
    p.descripcion = desc;
    p.comercio = normalizarComercio(desc);
  }
  if (c.categoria !== undefined) (sets.push("categoria = @categoria", "categorizado_por = 'usuario'"), (p.categoria = c.categoria));
  if (sets.length) db.prepare(`UPDATE movimientos SET ${sets.join(', ')} WHERE id = @id`).run(p);
  const fila = db.prepare('SELECT * FROM movimientos WHERE id = ?').get(id) as FilaMovimiento | undefined;
  return fila && aMovimiento(fila);
}

export function borrarMovimiento(db: DB, id: number): boolean {
  return db.prepare('DELETE FROM movimientos WHERE id = ?').run(id).changes > 0;
}

/** Aplica una categoría a todos los movimientos de un comercio y la recuerda para los próximos. */
export function categorizarComercio(db: DB, comercio: string, categoria: Categoria): number {
  guardarRegla(db, comercio, categoria, 'usuario');
  return db.prepare("UPDATE movimientos SET categoria = ?, categorizado_por = 'usuario' WHERE comercio = ?").run(categoria, comercio).changes;
}

export function actualizarCategoria(db: DB, id: number, categoria: Categoria, por: OrigenCategoria) {
  db.prepare('UPDATE movimientos SET categoria = ?, categorizado_por = ? WHERE id = ?').run(categoria, por, id);
}

export function guardarRegla(db: DB, comercio: string, categoria: Categoria, origen: 'usuario' | 'ia') {
  // Una corrección del usuario nunca se pisa con una sugerencia de la IA.
  db.prepare(`INSERT INTO reglas_comercio (comercio, categoria, origen) VALUES (?, ?, ?)
    ON CONFLICT(comercio) DO UPDATE SET categoria = excluded.categoria, origen = excluded.origen, actualizado_en = datetime('now')
    WHERE reglas_comercio.origen = 'ia' OR excluded.origen = 'usuario'`).run(comercio, categoria, origen);
}

export function buscarRegla(db: DB, comercio: string): { categoria: Categoria; origen: 'usuario' | 'ia' } | undefined {
  return db.prepare('SELECT categoria, origen FROM reglas_comercio WHERE comercio = ?').get(comercio) as
    | { categoria: Categoria; origen: 'usuario' | 'ia' }
    | undefined;
}

export function rangoDeDatos(db: DB): { desde: string | null; hasta: string | null; cantidad: number } {
  return db.prepare('SELECT MIN(fecha) desde, MAX(fecha) hasta, COUNT(*) cantidad FROM movimientos').get() as {
    desde: string | null;
    hasta: string | null;
    cantidad: number;
  };
}

export function auditar(db: DB, evento: string, detalle?: unknown, origen?: string) {
  db.prepare('INSERT INTO auditoria (evento, detalle, origen) VALUES (?, ?, ?)').run(
    evento,
    detalle === undefined ? null : typeof detalle === 'string' ? detalle : JSON.stringify(detalle),
    origen ?? null,
  );
}

export function leerAjuste(db: DB, clave: string): string | undefined {
  return (db.prepare('SELECT valor FROM ajustes WHERE clave = ?').get(clave) as { valor: string } | undefined)?.valor;
}

export function guardarAjuste(db: DB, clave: string, valor: string) {
  db.prepare('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').run(clave, valor);
}
