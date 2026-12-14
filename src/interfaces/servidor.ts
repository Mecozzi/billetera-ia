import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import { existsSync } from 'node:fs';
import { crearApp } from '../app.js';
import { config } from '../core/config.js';
import { hayClave } from '../seguridad/auth.js';
import { crearAPI } from './api.js';

const esLocal = ['127.0.0.1', 'localhost', '::1'].includes(config.host);
if (config.produccion && !config.dbKey) throw new Error('En producción la base tiene que estar cifrada: definí DB_ENCRYPTION_KEY (npm run generar-clave).');

const app = crearApp();
if (!hayClave(app.db) && !esLocal) {
  throw new Error(`Para escuchar en ${config.host} necesitás una contraseña: corré npm run definir-clave.`);
}

const http = new Hono();
// Cabeceras de seguridad: CSP estricta (solo recursos propios), sin iframes de terceros, sin sniffing de tipos.
http.use(
  '*',
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      baseUri: ["'none'"],
      objectSrc: ["'none'"],
    },
    strictTransportSecurity: config.cookieSegura ? 'max-age=31536000; includeSubDomains' : false,
    referrerPolicy: 'no-referrer',
  }),
);
// El log registra método, ruta y estado; nunca cuerpos (que tienen datos financieros).
http.use('/api/*', logger());
http.route(
  '/api',
  crearAPI(app, {
    permitirSinClave: esLocal && !config.produccion,
    // Detrás de un proxy, la IP real llega en X-Forwarded-For; solo se confía en ella si se configura.
    ipDe: (c) => (process.env.TRUST_PROXY === 'true' ? c.req.header('x-forwarded-for')?.split(',')[0].trim() : undefined) ?? getConnInfo(c).remote.address ?? 'desconocida',
  }),
);
http.get('/salud', (c) => c.json({ ok: true }));
if (existsSync('web/dist')) {
  http.use('/*', serveStatic({ root: './web/dist' }));
  http.get('*', serveStatic({ path: './web/dist/index.html' }));
}

serve({ fetch: http.fetch, port: config.port, hostname: config.host }, (info) => {
  console.log(
    `Billetera IA en http://${config.host}:${info.port} — chat ${app.agente ? 'activo' : 'desactivado (falta ANTHROPIC_API_KEY)'}` +
      ` · base ${config.dbKey ? 'cifrada' : 'SIN cifrar'} · ${hayClave(app.db) ? 'con contraseña' : 'sin contraseña (solo local)'}`,
  );
});
