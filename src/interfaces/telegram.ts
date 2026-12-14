import { Bot, InlineKeyboard, type Context } from 'grammy';
import cron from 'node-cron';
import { crearApp } from '../app.js';
import { config } from '../core/config.js';
import { importarArchivo, guardarYCategorizar } from '../importadores/index.js';
import { leerTicket } from '../importadores/ticket.js';
import { reporteMensual } from '../agente/reporte.js';
import { pesos } from '../core/formato.js';
import { auditar } from '../core/db.js';
import { ejecutarHerramienta } from '../agente/herramientas.js';
import { Limitador } from '../seguridad/limites.js';

if (!config.telegramToken) throw new Error('Falta TELEGRAM_BOT_TOKEN');
if (config.telegramIdsPermitidos.length === 0) throw new Error('Definí TELEGRAM_ALLOWED_IDS: el bot maneja datos financieros y no responde a desconocidos.');

const app = crearApp();
const bot = new Bot(config.telegramToken);

// Solo chats privados y autorizados: en un grupo, cualquiera leería tus números.
bot.use(async (ctx, next) => {
  if (ctx.chat?.type !== 'private') return;
  if (config.telegramIdsPermitidos.includes(String(ctx.chat.id))) return next();
  auditar(app.db, 'telegram_no_autorizado', undefined, String(ctx.chat.id));
  await ctx.reply(`No estás autorizado. Tu ID es ${ctx.chat.id}.`);
});

const limite = new Limitador(20, 60 * 1000);
bot.use(async (ctx, next) => {
  if (ctx.chat && limite.consumir(String(ctx.chat.id))) return ctx.reply('Muchos mensajes seguidos, esperá un minuto 🙏');
  return next();
});

const escribiendo = (ctx: Context) => ctx.replyWithChatAction('typing').catch(() => {});

bot.command('start', (ctx) =>
  ctx.reply(
    'Hola! Soy tu billetera con IA 💸\n\n' +
      '• Preguntame lo que quieras: "¿cuánto gasté en delivery este mes?", "¿qué suscripciones aumentaron?", "¿llego a la meta del viaje?"\n' +
      '• Mandame el CSV del banco o el PDF del resumen de la tarjeta y lo cargo.\n' +
      '• Mandame una foto de un ticket y lo registro.\n\n' +
      'Comandos: /resumen /reporte /nuevo',
  ),
);
bot.command('nuevo', (ctx) => (app.sesiones.limpiar(String(ctx.chat.id)), ctx.reply('Listo, empezamos una charla nueva.')));
bot.command(['resumen', 'reporte'], async (ctx) => {
  await escribiendo(ctx);
  await ctx.reply(await reporteMensual(app));
});

bot.on('message:document', async (ctx) => {
  const doc = ctx.message.document;
  if (!doc.file_name || !/\.(csv|pdf|txt)$/i.test(doc.file_name)) return ctx.reply('Mandame un CSV o el PDF del resumen.');
  await escribiendo(ctx);
  const file = await ctx.getFile();
  const r = await fetch(`https://api.telegram.org/file/bot${config.telegramToken}/${file.file_path}`);
  if ((doc.file_size ?? 0) > 10 * 1024 * 1024) return ctx.reply('El archivo es muy grande (máx. 10 MB).');
  const res = await importarArchivo(app.db, app.ia, doc.file_name, Buffer.from(await r.arrayBuffer())).catch((e: Error) => e);
  if (res instanceof Error) return ctx.reply(`No pude importarlo: ${res.message}`);
  auditar(app.db, 'importacion', { archivo: doc.file_name, insertados: res.insertados }, `telegram:${ctx.chat.id}`);
  await ctx.reply(
    `✅ ${res.insertados} movimientos nuevos (${res.duplicados} ya estaban).\n` +
      `Categorizados: ${res.categorizacion.porOrigen.regla + res.categorizacion.porOrigen.aprendido} por reglas, ${res.categorizacion.porOrigen.ia} con IA, ${res.categorizacion.porOrigen.sin_clasificar} sin clasificar.` +
      (res.errores.length ? `\n⚠️ ${res.errores.length} líneas no se pudieron leer.` : ''),
  );
});

bot.on('message:photo', async (ctx) => {
  if (!app.ia) return ctx.reply('Para leer tickets necesito ANTHROPIC_API_KEY.');
  await escribiendo(ctx);
  const foto = ctx.message.photo[ctx.message.photo.length - 1];
  const file = await ctx.api.getFile(foto.file_id);
  const img = await fetch(`https://api.telegram.org/file/bot${config.telegramToken}/${file.file_path}`);
  const mov = await leerTicket(app.ia, Buffer.from(await img.arrayBuffer()).toString('base64'), 'image/jpeg');
  if (!mov) return ctx.reply('No pude leer un comprobante en esa foto 🤔');
  await guardarYCategorizar(app.db, app.ia, 'ticket', [mov]);
  await ctx.reply(`🧾 Registré ${mov.descripcion} por ${pesos(mov.monto)} el ${mov.fecha}.`);
});

bot.on('message:text', async (ctx) => {
  if (!app.agente) return ctx.reply('Para charlar necesito ANTHROPIC_API_KEY. Mientras, probá /resumen.');
  await escribiendo(ctx);
  const id = String(ctx.chat.id);
  const r = await app.agente.responder(ctx.message.text, app.sesiones.historial(id));
  app.sesiones.agregar(id, ctx.message.text, r.texto);
  app.pendientes.registrar(id, r.pendientes);
  await ctx.reply(r.texto);
  // Cada cambio que propuso el agente se confirma con un botón.
  for (const p of r.pendientes) {
    await ctx.reply(`¿Confirmás ${p.herramienta.replace(/_/g, ' ')}?\n${JSON.stringify(p.input)}`, {
      reply_markup: new InlineKeyboard().text('✅ Confirmar', `ok:${p.id}`).text('❌ Cancelar', `no:${p.id}`),
    });
  }
});

bot.callbackQuery(/^(ok|no):(.+)$/, async (ctx) => {
  const [, decision, accionId] = ctx.match;
  const accion = app.pendientes.tomar(accionId, String(ctx.chat!.id));
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup();
  if (!accion) return ctx.reply('Esa acción venció o ya se usó.');
  if (decision === 'no') return ctx.reply('Cancelado 👍');
  const r = await ejecutarHerramienta(accion.herramienta, accion.input, app.ctx);
  auditar(app.db, 'accion_confirmada', { herramienta: accion.herramienta, ok: r.ok }, `telegram:${ctx.chat!.id}`);
  await ctx.reply(r.ok ? 'Listo ✅' : `No se pudo: ${r.resultado}`);
});

bot.catch((err) => console.error('[telegram]', err.error));

// El día 1 de cada mes a las 9: reporte del mes que cerró, a todos los chats autorizados.
cron.schedule(
  '0 9 1 * *',
  async () => {
    const texto = await reporteMensual(app);
    for (const id of config.telegramIdsPermitidos) await bot.api.sendMessage(id, texto).catch(console.error);
  },
  { timezone: 'America/Argentina/Buenos_Aires' },
);

bot.start({ onStart: (me) => console.log(`Bot @${me.username} escuchando`) });
