/**
 * Arranca todo en un solo proceso: dashboard + API y, si está configurado, el bot de Telegram.
 * Es lo que ejecuta el inicio automático de Windows (ver windows/instalar.ps1).
 */
import { config } from './core/config.js';
await import('./interfaces/servidor.js');
if (config.telegramToken && config.telegramIdsPermitidos.length > 0) {
  await import('./interfaces/telegram.js');
} else {
  console.log('Bot de Telegram desactivado: completá TELEGRAM_BOT_TOKEN y TELEGRAM_ALLOWED_IDS en .env para usarlo.');
}
