# Eventos de cada sesión · formato v1 (Wassup Timing)

Para animar la vista de Wassup Timing, cada sesión deja, además del latido, un registro de **qué clase de cosa ocurre** (una herramienta, una edición, un subagente...) y **nunca de qué trata**. Lo escribe `latido-hook.mjs` desde los hooks de Claude Code; lo lee la vista.

## Dónde
`<carpeta-compartida>/timing/eventos/<sesion>.jsonl`, carpeta hermana de `latidos/` y `titulos/`.

Un fichero por sesión, **solo se le añaden líneas**. Única excepción: las líneas del segundo en curso se pueden reescribir para agrupar (ver «Agrupación»); nada anterior se toca.

## Rotación
- Cuando el fichero pasa de ~1 MB (1.048.576 bytes) o es de otro día (UTC), se renombra a `<sesion>-AAAA-MM-DD.jsonl` (día del fichero; si ya existe, `<sesion>-AAAA-MM-DD-1.jsonl`, `-2`...) y se empieza uno nuevo.
- Al rotar se borran los rotados de esa sesión con más de 7 días.

## Línea (JSON, una por línea)
```json
{"hora":"2026-10-14T10:00:01.000Z","sesion":"sesion-a","tipo":"herramienta","n":2,"nombre":"Edit"}
```
**Lista blanca de campos: `hora`, `sesion`, `tipo`, `n`, `nombre`, `ext`, `sub`, `a`, `op`.** Un campo de más se descarta; un valor que no encaja con el patrón, también.

| Campo | Qué es |
|---|---|
| `hora` | ISO 8601 en UTC, con la Z |
| `sesion` | letras, números o guion, como en el latido: el nombre que recibe el hook con `--sesion` al instalarlo |
| `tipo` | uno de la tabla siguiente |
| `n` | opcional: nº de eventos iguales agrupados en ese segundo (si falta, 1). En `tokens`, el nº de tokens |
| `nombre` | opcional, según el tipo; solo `[A-Za-z0-9_:.-]`, máx. 40 |
| `ext` | opcional, solo en `edicion`: extensión en minúsculas, sin punto, `[a-z0-9]{1,8}` |
| `sub` | opcional: si el evento ocurre DENTRO de un subagente (el hook trae `agent_id`), los 6 primeros caracteres hex del SHA-256 de ese `agent_id`, `[0-9a-f]{6}`. Nunca el id entero. Sirve para contar subagentes vivos |
| `a` | opcional, solo en `mensaje_sesion`: la sesión receptora, SOLO si es una sesión conocida (tiene un latido en `latidos/` o figura en `timing/alias.json`); `[A-Za-z0-9-]{1,64}`, en minúsculas. Un destinatario desconocido no deja campo. Nunca el texto del mensaje |
| `op` | obligatorio y solo en `compartida`: `lee` o `escribe`. Nunca la ruta |

## Tipos
| `tipo` | Cuándo | Campos extra |
|---|---|---|
| `herramienta` | PostToolUse | `nombre` = `tool_name` (Bash, Edit, Write, Read, Grep, Glob, WebSearch, WebFetch, Agent, SendMessage...). Las `mcp__*` van como `MCP:<servidor>`. Un nombre raro, `otra` |
| `edicion` | PostToolUse de Edit, Write, NotebookEdit (y MultiEdit) | `ext` (si el fichero no tiene extensión, sin campo). Nunca la ruta ni el nombre |
| `subagente_inicio` / `subagente_fin` | SubagentStart / SubagentStop | `nombre` = tipo de agente, si el hook lo trae; si no, sin nombre |
| `consulta_web` | PostToolUse de WebSearch o WebFetch (además del evento `herramienta`) | ninguno. Sin URL ni búsqueda |
| `mensaje_sesion` | PostToolUse de SendMessage (además de `herramienta`) | `a`, solo si el destinatario es una sesión conocida (se quita un «[ref]» final). Sin texto |
| `compartida` | PostToolUse de Read, Grep o Glob (`op`=`lee`) o de Edit, Write, NotebookEdit o MultiEdit (`op`=`escribe`) sobre una ruta absoluta DENTRO de la carpeta compartida | `op`. Nunca la ruta; Bash no cuenta; sin `--root`, no se escribe |
| `tokens` | PostToolUse, Stop, SubagentStop, si hay transcript | `n` = input_tokens + output_tokens del último bloque `usage` del final del transcript (últimos ~64 KB). Aproximado; se omite si no se puede saber, y no se repite si el dato no ha cambiado |
| `espera_titular` | Stop o Notification: la sesión espera al titular (la persona responsable del proyecto) | ninguno |

### `alias.json` (opcional)
`<carpeta-compartida>/timing/alias.json`: una lista de nombres de sesión (`["sesion-a","sesion-b"]`) o un objeto `{ "alias": "sesion" }`. Sirve para que un destinatario con otro nombre cuente como una sesión conocida. Lo que no encaje con `[A-Za-z0-9-]{1,64}` se ignora.

## PROHIBIDO
Ningún contenido: ni textos, ni rutas, ni URLs, ni comandos, ni nombres de fichero (solo la extensión), ni destinatarios que no sean una sesión conocida, ni resultados. De cada entrada del hook solo se leen `hook_event_name`, `tool_name`, la extensión de `tool_input.file_path` (o `notebook_path`), el destinatario `tool_input.to` (solo para compararlo con las sesiones conocidas) y si `file_path`, `notebook_path` o `path` cae dentro de la carpeta compartida (solo se compara), el tipo de agente, el `agent_id` (solo para su hash corto) y `transcript_path` (del que solo salen dos números). Todo lo demás se ignora.

## Agrupación
Si en el mismo segundo ya hay una línea con el mismo `tipo`, `nombre`, `ext`, `sub`, `a` y `op`, se suma `n` en vez de añadir otra (se reescribe como mucho el final del fichero que cae en ese segundo).

## Quién lee
Tolerar líneas cortadas o inválidas (se saltan), campos desconocidos (se ignoran) y la ausencia de `n` (vale 1). Los ficheros `*.tokens.estado` de la carpeta son del hook (para no repetir tokens): ignorarlos; solo valen los `.jsonl`.

### Subagentes vivos (cómo los cuenta la vista)
- Con `sub`: un subagente aparece con el primer evento de ese `sub` y se va con su `subagente_fin` o a los 90 s sin ningún evento con ese `sub`.
- Sin `sub`: empieza con un `subagente_inicio` o con un `herramienta` de nombre `Agent` sin ningún `subagente_fin` en los 5 s anteriores (un Agent síncrono da su PostToolUse después de su SubagentStop); se va con un `subagente_fin` o a los 5 min de su inicio.

## Ejemplo (simulado)
```jsonl
{"hora":"2026-10-14T10:00:01.000Z","sesion":"sesion-a","tipo":"herramienta","n":2,"nombre":"Edit"}
{"hora":"2026-10-14T10:00:01.000Z","sesion":"sesion-a","tipo":"edicion","n":2,"ext":"ts"}
{"hora":"2026-10-14T10:00:03.000Z","sesion":"sesion-a","tipo":"consulta_web"}
{"hora":"2026-10-14T10:00:04.000Z","sesion":"sesion-a","tipo":"subagente_inicio","nombre":"Explore","sub":"3fa9c1"}
{"hora":"2026-10-14T10:00:04.000Z","sesion":"sesion-a","tipo":"herramienta","nombre":"Read","sub":"3fa9c1"}
{"hora":"2026-10-14T10:00:05.000Z","sesion":"sesion-a","tipo":"espera_titular"}
```

## Instalar
`instalar-hooks.mjs` registra `latido-hook.mjs` en los 8 eventos (SessionStart, UserPromptSubmit, PostToolUse, Stop, Notification, SessionEnd, SubagentStart y SubagentStop), con copia previa de la configuración; `--quitar` quita solo sus propias entradas (lo que hayas cambiado después se respeta). Desactivado por defecto: solo se instala si el usuario lanza el instalador, y `--root` (o `WASSUP_ROOT`) es obligatorio; el hook sin carpeta compartida no escribe nada. Es opcional: Wassup funciona igual sin él.
