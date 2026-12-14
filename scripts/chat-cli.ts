import { createInterface } from 'node:readline/promises';
import { crearApp } from '../src/app.js';

const app = crearApp();
if (!app.agente) {
  console.error('Configurá ANTHROPIC_API_KEY para chatear con el agente.');
  process.exit(1);
}
const rl = createInterface({ input: process.stdin, output: process.stdout });
console.log('Billetera IA — escribí tu pregunta (Ctrl+C para salir)\n');
for (;;) {
  const q = await rl.question('> ');
  if (!q.trim()) continue;
  const r = await app.agente.responder(q, app.sesiones.historial('cli'));
  app.sesiones.agregar('cli', q, r.texto);
  console.log(`\n\x1b[2m[${r.pasos.map((p) => p.herramienta).join(' → ') || 'sin herramientas'}]\x1b[0m\n${r.texto}\n`);
}
