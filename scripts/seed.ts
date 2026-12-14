import { writeFileSync } from 'node:fs';
import { abrirDB } from '../src/core/db.js';
import { config } from '../src/core/config.js';
import { crearClienteIA } from '../src/agente/cliente.js';
import { guardarYCategorizar } from '../src/importadores/index.js';
import { definirMeta, definirPresupuesto } from '../src/analisis/planificacion.js';
import { aCSV, generarMovimientosEjemplo } from './generar-ejemplo.js';

const movs = generarMovimientosEjemplo();
writeFileSync('data/ejemplo/movimientos.csv', aCSV(movs));

const db = abrirDB(config.dbPath, config.dbKey || undefined);
const r = await guardarYCategorizar(db, crearClienteIA(), 'ejemplo', movs);
definirPresupuesto(db, 'Delivery y restaurantes', 150_000);
definirPresupuesto(db, 'Supermercado', 420_000);
definirPresupuesto(db, 'Transporte', 90_000);
definirMeta(db, 'Viaje a Curazao', 2_500, '2027-02-01', 900);
console.log(`Base de ejemplo en ${config.dbPath}:`, r);
