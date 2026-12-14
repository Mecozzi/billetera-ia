import { crearClienteIA } from '../src/agente/cliente.js';
import { Agente } from '../src/agente/agente.js';
import { abrirDB } from '../src/core/db.js';
import { crearApp } from '../src/app.js';
import { MercadoFijo } from '../src/externos/mercado.js';
import { guardarYCategorizar } from '../src/importadores/index.js';
import { generarMovimientosEjemplo } from '../scripts/generar-ejemplo.js';
import { definirMeta, definirPresupuesto } from '../src/analisis/planificacion.js';
import { CASOS } from './casos.js';

const ia = crearClienteIA();
if (!ia) {
  console.error('Los evals usan Claude real: configurá ANTHROPIC_API_KEY.');
  process.exit(1);
}

let aprobados = 0;
let tokens = 0;
for (const caso of CASOS) {
  // Base nueva por caso: un caso no puede contaminar al siguiente.
  const db = abrirDB(':memory:');
  await guardarYCategorizar(db, null, 'ejemplo', generarMovimientosEjemplo('2026-12-12'));
  definirPresupuesto(db, 'Delivery y restaurantes', 150_000);
  definirMeta(db, 'Viaje a Curazao', 2_500, '2027-02-01', 900);
  const app = crearApp({ db, ia, mercado: new MercadoFijo(), hoy: () => '2026-12-12' });
  const r = await new Agente(ia, app.ctx).responder(caso.pregunta);
  const usadas = new Set(r.pasos.map((p) => p.herramienta));
  const fallas = [
    ...caso.debeUsar.filter((h) => !usadas.has(h)).map((h) => `no usó ${h}`),
    ...(caso.noDebeUsar ?? []).filter((h) => usadas.has(h)).map((h) => `usó ${h} sin que se lo pidan`),
    ...caso.debeMencionar.filter((re) => !re.test(r.texto)).map((re) => `no menciona ${re}`),
  ];
  tokens += r.uso.entrada + r.uso.salida;
  if (fallas.length === 0) aprobados++;
  console.log(`${fallas.length ? '✗' : '✓'} ${caso.id} [${[...usadas].join(', ')}]${fallas.length ? '\n    ' + fallas.join('\n    ') + '\n    → ' + r.texto.replace(/\n/g, ' ').slice(0, 300) : ''}`);
}
console.log(`\n${aprobados}/${CASOS.length} casos aprobados · ${tokens} tokens`);
process.exit(aprobados === CASOS.length ? 0 : 1);
