// Carga el archivo .env de la carpeta del proyecto (Node 20.12+ lo trae incorporado, sin dependencias).
// Las variables que ya estén definidas en el sistema tienen prioridad. En los tests no se carga.
if (!process.env.VITEST) {
  try {
    process.loadEnvFile('.env');
  } catch {
    // sin .env: se usan las variables del entorno
  }
}

export const config = {
  dbPath: process.env.DB_PATH ?? './billetera.db',
  /** Clave de cifrado de la base (SQLCipher). Obligatoria en producción. */
  dbKey: process.env.DB_ENCRYPTION_KEY ?? '',
  produccion: process.env.NODE_ENV === 'production',
  host: process.env.HOST ?? '127.0.0.1',
  /** Marcar la cookie de sesión como Secure (poner en true detrás de HTTPS). */
  cookieSegura: process.env.COOKIE_SECURE === 'true',
  port: Number(process.env.PORT ?? 3000),
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
  modelo: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5',
  telegramToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
  telegramIdsPermitidos: (process.env.TELEGRAM_ALLOWED_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};

/** Fecha "de hoy". Se puede fijar con HOY=YYYY-MM-DD para demos y evals reproducibles. */
export const hoy = () => process.env.HOY ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });
