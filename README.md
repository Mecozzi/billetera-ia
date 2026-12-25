# 💸 Billetera IA

**Agente de IA de finanzas personales pensado para Argentina, y para cualquier persona: no hace falta saber leer un gráfico.** Le subís el CSV del banco o el PDF del resumen de la tarjeta, anotás a mano lo que pagás en efectivo (o le mandás la foto de un ticket por Telegram) y le preguntás en lenguaje natural:

> *"¿Qué suscripciones me aumentaron más que la inflación?"* · *"¿Cómo vengo el mes que viene con las cuotas?"* · *"¿Cuánto gasté en delivery en dólares?"* · *"¿Gasto más en el súper que en julio o es todo inflación?"* · *"¿Cuánto tengo comprometido en cuotas en enero?"* · *"¿Llego con la plata para el viaje?"*

El agente (Claude con *tool use*) decide qué herramientas usar, consulta tus datos, el dólar del día y la inflación del INDEC, y responde con números reales. Nunca inventa montos: todo sale de una herramienta.

![Billetera en el celular: inicio, gastos y anotar un gasto](docs/app-movil.png)

![Billetera en la compu](docs/dashboard.png)

*Los datos de las capturas son 100 % inventados (generados con `npm run seed`).*

### Pensada para cualquiera

- **Bille, la billetera de la app, te cuenta cómo venís con la cara:** contenta si gastás menos de lo normal, tranqui si vas parejo, preocupada si te estás pasando. Se entiende sin leer un solo número.
- **Se entiende sin gráficos.** El inicio responde con una frase: *"Este mes venís gastando más que de costumbre. Llevás $753.340; si seguís así llegás a unos $1.200.000 y normalmente gastás $940.000"*. Las categorías se explican como *"$33 de cada $100 que gastaste"*, no con porcentajes ni ejes.
- **Funciona como una app.** Pestañas abajo en el celular (al costado en la compu), botón **Anotar** siempre a mano, y se puede instalar como app desde Chrome o Edge (manifest + ícono propio).
- **Anotar un gasto lleva tres toques:** monto, categoría (con su ícono) y listo. La fecha queda en hoy.
- **Corregir también:** tocás cualquier gasto para cambiarle la categoría, el monto o la fecha, o borrarlo. Al cambiar la categoría podés aplicarla a todo ese comercio, y lo que importes después ya entra bien.
- **El detalle sigue estando** en *Análisis*: regla del mes, comparación entre meses ajustada por inflación, flujo de los próximos meses, suscripciones, presupuestos y metas.

---

## Qué hace

| | |
|---|---|
| ✍️ **Anotás a mano** | Efectivo, transferencias, lo que sea: monto, categoría y fecha en una hoja simple. Dos cafés iguales el mismo día son dos gastos (lo manual no se deduplica). Editar y borrar desde la lista de gastos, con auditoría. |
| 📥 **Importa cualquier banco** | CSV con detección automática de columnas y formato argentino (`1.234,56`, `;`, débito/crédito), PDF de resumen de tarjeta (cuotas `C.03/12`, columna en dólares, devoluciones) y fotos de tickets con la visión de Claude. Reimportar el mismo archivo no duplica nada. |
| 🏷️ **Categoriza y aprende** | Cascada barata → cara: lo que corregiste antes → reglas → Claude (una sola llamada por lote, por comercio único) → "Otros". Lo que resuelve la IA o corregís vos queda guardado y no se vuelve a preguntar. |
| 🔁 **Detecta suscripciones y aumentos** | Encuentra débitos mensuales sin depender de la categoría, distingue suscripciones (monto fijo con escalones) de servicios (luz, gas, internet), marca las que dejaste de pagar y **compara cada aumento contra la inflación del mismo período**. |
| 💳 **Sigue las cuotas** | Cuántas faltan, saldo pendiente, cuándo termina cada compra y cuánto te comprometen los próximos meses. |
| 🚨 **Encuentra cosas raras** | Gastos inusuales (mediana + MAD, robusto a outliers), posibles dobles cobros y categorías que se dispararon contra tu promedio. Todo explicable, sin caja negra. |
| 📈 **Nominal vs. real** | Ajusta por IPC para responder si gastás más o si es la inflación. Convierte gastos a dólares **a la cotización de cada día** (oficial, blue, MEP o tarjeta). |
| 🔮 **Proyecta el mes y los que vienen** | Cierre del mes en curso (gastado + lo que solés gastar de acá a fin de mes + fijos pendientes) y flujo de caja de los próximos meses: cuotas exactas con su número, suscripciones, gasto habitual e ingresos ajustados por inflación esperada, ahorro en pesos y dólares, el mes más pesado y cuándo te liberás de cada cuota. |
| 🎯 **Presupuestos y metas** | Presupuestos por categoría con "disponible por día" y metas de ahorro en dólares que contrastan lo necesario con lo que realmente te sobra cada mes. |

## 🔒 Seguridad y privacidad

Son datos financieros, así que la seguridad es parte del diseño, no un agregado. Detalle completo en [SECURITY.md](SECURITY.md).

- **Base cifrada** con SQLCipher (AES-256): si alguien copia el archivo o un backup, no puede leer nada.
- **Contraseña** con hash scrypt, sesiones en cookie `HttpOnly` + `SameSite=Strict`, bloqueo tras 5 intentos fallidos.
- **Humano en el loop**: el agente puede *proponer* cambios (presupuestos, metas, categorías) pero **nunca ejecutarlos solo**. Cada cambio se confirma con un botón. Esto también neutraliza el *prompt injection*: un texto malicioso dentro de un resumen no puede modificar tus datos.
- **Minimización de datos**: CBU, tarjetas, CUIT, DNI, emails y alias se enmascaran antes de guardarse, así que nunca llegan a la IA.
- **Defensas web**: CSP estricta, protección CSRF, validación del contenido real de los archivos, límites de tamaño y de pedidos por minuto, errores sin detalles internos.
- **Auditoría** de logins, importaciones y cambios. **Exportar** y **borrar** todos tus datos desde el dashboard.
- **Por defecto, solo local**: escucha en `127.0.0.1`; para exponerlo exige contraseña, y en producción exige la base cifrada.
- **CI de seguridad**: gitleaks (secretos), `npm audit` (dependencias) y CodeQL (análisis estático).

## Cuatro formas de usarlo, un solo núcleo

```mermaid
flowchart LR
  subgraph Interfaces
    W[Dashboard React<br/>+ chat] --> API
    T[Bot de Telegram<br/>texto · archivos · fotos<br/>reporte mensual automático]
    M[Servidor MCP<br/>Claude Desktop · Claude Code · Cursor]
    C[CLI]
  end
  API[API REST<br/>Hono] --> AG
  T --> AG
  C --> AG
  M --> H
  AG[Agente<br/>loop de tool use<br/>con Claude] --> H[19 herramientas<br/>validadas con zod]
  H --> AN[Análisis<br/>funciones puras]
  H --> DB[(SQLite)]
  H --> EX[Dólar e inflación<br/>dolarapi · argentinadatos<br/>con caché y fallback]
  I[Importadores<br/>CSV · PDF · ticket] --> CAT[Categorizador<br/>reglas → memoria → IA] --> DB
```

- **Web / app**: vista simple para cualquiera (inicio, gastos, cuotas), anotar y corregir gastos, análisis detallado y chat que muestra qué herramientas usó el agente para cada respuesta. Responsive e instalable.
- **Telegram**: le escribís, le mandás el resumen o la foto del ticket desde el celular. El día 1 de cada mes te manda el reporte del mes que cerró. Solo responde a los chats autorizados.
- **MCP**: las mismas 19 herramientas, disponibles desde Claude Desktop, Claude Code o Cursor.
- **CLI**: `npm run chat`.

## Decisiones de diseño

- **Las herramientas son la única fuente de números.** El *system prompt* lo exige y la arquitectura lo garantiza: el modelo razona y redacta; los cálculos son funciones puras con tests.
- **Una sola definición por herramienta.** Cada herramienta es un esquema zod + una función. De ahí salen el JSON Schema para la API de Claude, la validación de entrada, el servidor MCP y los endpoints de la web.
- **Errores que el modelo puede corregir.** Si Claude manda parámetros inválidos, la herramienta devuelve el error de validación como `tool_result` con `is_error` y el modelo reintenta solo.
- **Herramientas en paralelo y límite de pasos.** Las llamadas de un mismo turno se ejecutan con `Promise.all`; el loop corta a las 8 iteraciones.
- **Cache de prompt.** Sistema y definiciones de herramientas van con `cache_control`, así cada turno de la conversación es más barato y rápido.
- **La IA es opcional donde puede serlo.** Sin API key, la importación, la categorización por reglas, el dashboard, el MCP y el reporte mensual siguen funcionando.
- **Idempotencia.** Cada movimiento tiene un hash determinístico: reimportar un resumen no duplica. Dos compras idénticas el mismo día en el mismo archivo sí se cuentan dos veces.
- **Lo del usuario manda.** Una corrección manual nunca la pisa una sugerencia de la IA (lo garantiza un `ON CONFLICT … WHERE` en SQL).
- **Comparaciones honestas.** El mes en curso se compara contra los mismos días del mes anterior, y la serie de inflación excluye el mes incompleto.

## Cómo correrlo

Requisitos: Node 20+ (o Docker).

```bash
npm install && (cd web && npm install)
cp .env.example .env          # completá ANTHROPIC_API_KEY para el chat
npm run generar-clave         # pegá el resultado en DB_ENCRYPTION_KEY del .env
npm run seed                  # carga 6 meses de datos inventados (en la base cifrada)
npm run definir-clave         # contraseña del dashboard
(cd web && npm run build)
npm run dev                   # http://localhost:3000
```

### En Windows, sin abrir la terminal

Con el `.env` completo, una sola vez:

```powershell
powershell -ExecutionPolicy Bypass -File windows\instalar.ps1
```

Compila todo, la configura para **arrancar sola al iniciar sesión** (en segundo plano, sin ventanas; con el bot de Telegram si está configurado) y crea el acceso directo **Billetera IA** en el escritorio. Los logs quedan en `logs\billetera.log`. Para detenerla: `windows\detener.ps1`; para quitar el inicio automático (sin borrar datos): `windows\desinstalar.ps1`.

Para desarrollo del frontend con recarga en caliente: `npm run dev` en la raíz y `npm run dev` en `web/` (Vite hace de proxy de `/api`).

Con Docker:

```bash
npm run generar-clave                          # poné DB_ENCRYPTION_KEY en .env
docker compose run --rm web node dist/cli/definir-clave.js   # contraseña (la imagen escucha en la red interna de Docker)
docker compose up --build                      # web + API en http://127.0.0.1:3000
docker compose --profile telegram up --build   # + bot de Telegram
```

### Bot de Telegram

1. Creá un bot con [@BotFather](https://t.me/BotFather) y poné el token en `TELEGRAM_BOT_TOKEN`.
2. Corré `npm run telegram` y escribile: te responde con tu ID de chat.
3. Poné ese ID en `TELEGRAM_ALLOWED_IDS` y reinicialo.

### Desde Claude Desktop (MCP)

`npm run build` y agregá esto a la configuración de Claude Desktop:

```json
{
  "mcpServers": {
    "billetera-ia": {
      "command": "node",
      "args": ["/ruta/a/billetera-ia/dist/interfaces/mcp.js"],
      "env": { "DB_PATH": "/ruta/a/billetera-ia/billetera.db", "DB_ENCRYPTION_KEY": "tu-clave" }
    }
  }
}
```

## Tests y evals

```bash
npm test          # 109 tests: unitarios (parsers, categorizador, análisis, loop agéntico, API, MCP, mercado, seguridad) + integración
(cd web && npm test)   # formato y lectura de montos que escribe la persona
npm run evals     # casos contra Claude real (requiere ANTHROPIC_API_KEY)
```

- **Tests de integración** (`tests/integracion.test.ts`): levantan la API real sobre HTTP con una base SQLCipher en disco y recorren el uso diario de punta a punta: sin sesión no se lee nada → login (contraseña incorrecta rechazada, cookie `HttpOnly` + `SameSite=Strict`) → importar un CSV dos veces sin duplicar → CSRF rechazado desde otro sitio → anotar gastos a mano (dos iguales cuentan como dos) y validación de lo que se anota → corregir la categoría de un comercio y comprobar que el próximo resumen ya entra bien → editar y borrar → el resumen del mes refleja todo → cada cambio queda en la auditoría → el archivo en disco no se puede abrir sin la clave → al cerrar sesión se pierde el acceso.
- **Tests de seguridad**: el archivo cifrado no contiene texto legible y no abre con otra clave; la API no devuelve datos sin sesión; fuerza bruta bloqueada; CSRF rechazado; una acción propuesta por el agente no se ejecuta sin confirmación, no se puede confirmar desde otra sesión ni reutilizar; una "orden" inyectada no cambia datos.
- **Tests** (Vitest): el loop del agente se prueba con un cliente de Claude guionado (herramientas en paralelo, errores, límite de iteraciones, historial, cache). El MCP se prueba con un cliente real sobre transporte en memoria.
- **Evals** (`evals/`): preguntas reales con aserciones sobre qué herramientas debe usar el agente, qué datos debe mencionar y qué herramientas **no** debe usar (por ejemplo, no crear un presupuesto si no se lo pidieron). Corren en CI cuando el repo tiene el secreto `ANTHROPIC_API_KEY`.

## Stack

TypeScript · Node.js · Anthropic SDK (tool use, visión, cache de prompt) · Model Context Protocol · Hono · SQLite + SQLCipher · Zod · grammY · React + Vite · Vitest · Docker · GitHub Actions

## Estructura

```
src/
  agente/        loop agéntico, herramientas, prompt, reporte mensual
  analisis/      suscripciones, cuotas, anomalías, inflación, proyección, presupuestos y metas (funciones puras)
  core/          base de datos, categorizador, normalización de comercios, formato
  externos/      dólar e inflación con caché y modo sin conexión
  importadores/  CSV, PDF de resumen de tarjeta, tickets por foto
  seguridad/     contraseña y sesiones, límites de pedidos, enmascarado de datos sensibles
  interfaces/    API REST, servidor web, bot de Telegram, servidor MCP
web/             dashboard React
evals/           evaluación del agente contra Claude
tests/           tests unitarios y de integración
```

## Notas

- Cotizaciones: [dolarapi.com](https://dolarapi.com) (del día) y [argentinadatos.com](https://argentinadatos.com) (histórico e inflación mensual). Sin conexión se usan valores de ejemplo, y la interfaz lo avisa.
- No es asesoramiento financiero.

## Licencia

MIT
