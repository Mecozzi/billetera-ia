# Seguridad

Billetera IA maneja datos financieros personales. Este documento resume el modelo de amenazas y las defensas.

## Qué se protege y de quién

| Amenaza | Defensa |
|---|---|
| Alguien copia el archivo de la base o un backup | Base completa cifrada con SQLCipher (AES-256). Sin `DB_ENCRYPTION_KEY` es ilegible. En producción el servidor no arranca sin clave. |
| Alguien en la misma red abre el dashboard | Por defecto escucha solo en `127.0.0.1`. Para exponerlo hace falta una contraseña (el servidor no arranca sin ella). |
| Adivinar la contraseña | Hash scrypt con sal; comparación en tiempo constante; 5 intentos cada 15 min por IP; intentos fallidos auditados. |
| Robo de sesión | Token aleatorio de 256 bits en cookie `HttpOnly` + `SameSite=Strict` (+ `Secure` con HTTPS). En la base se guarda solo el hash del token. Vence a las 12 h; logout y cambio de clave la invalidan en el servidor. |
| CSRF | Cookie `SameSite=Strict`, verificación de `Origin` en formularios y API sin CORS. |
| XSS / clickjacking | Content-Security-Policy estricta (solo recursos propios, sin inline scripts), `frame-ancestors 'none'`, `nosniff`, `no-referrer`. React escapa todo el contenido. |
| Archivos maliciosos | Se valida el contenido real (firma `%PDF-`, UTF-8 sin binarios), tamaño máximo 10 MB y límite de cuerpo en el resto de la API. |
| **Prompt injection** (un texto en un resumen que intenta darle órdenes a la IA) | Las herramientas que modifican datos **nunca se ejecutan solas**: quedan como propuesta y la persona las confirma con un botón, desde la misma sesión, una sola vez y antes de que venzan. El prompt marca las descripciones como datos, no instrucciones, y se acotan a 120 caracteres. |
| Exposición de datos a terceros (IA) | Minimización: antes de guardar se enmascaran CBU/CVU, tarjetas, CUIT/CUIL, DNI, emails y alias. A Claude le llegan resultados de herramientas (montos agregados y nombres de comercios), no los archivos originales. |
| Abuso de costos de la API | 20 mensajes por minuto en el chat y en Telegram. |
| Bot de Telegram usado por otra persona | Lista blanca de IDs, solo chats privados (nunca grupos), intentos no autorizados auditados. |
| Fugas por errores o logs | Los errores inesperados devuelven "Error interno" sin detalles; el log HTTP no registra cuerpos. |
| Secretos en el repo | `.env` en `.gitignore`; escaneo de secretos (gitleaks) y de dependencias (`npm audit`) y análisis estático (CodeQL) en CI. |

## Tus datos son tuyos

- **Exportar todo** (JSON) y **borrar todo** desde el menú 🔒 del dashboard (borrar exige escribir `BORRAR TODO`).
- **Auditoría**: `GET /api/auditoria` lista logins, intentos fallidos, importaciones, cambios confirmados, exportaciones y borrados.

## Límites conocidos

- Es una app de un solo usuario. Los límites de intentos viven en memoria (se reinician con el proceso).
- Telegram guarda en sus servidores los archivos que se le envían al bot.
- Si perdés `DB_ENCRYPTION_KEY`, los datos no se pueden recuperar (es el punto del cifrado).

## Reportar una vulnerabilidad

Abrí un *security advisory* privado en GitHub en lugar de un issue público.
