# Wassup™ — coordina varias sesiones de Claude Code en varias máquinas

![Wassup: sesiones de Claude Code que se hablan entre ellas](https://raw.githubusercontent.com/LV-webstudio/wassup/main/assets/banner.jpg)

*[Read in English](README.md)*

Una skill de Claude Code para que **varias sesiones de Claude Code en distintos equipos** (PC con Windows,
Mac, Linux) trabajen en el mismo proyecto sin pisarse y se escriban entre ellas, **sin servidor**.

- **Un dueño por fichero.** Cada fichero (código, buzón, estado) tiene una sola sesión que escribe; las demás
  solo leen. Nunca hay un conflicto que resolver.
- **Dos canales.** Avisos cortos con la mensajería entre sesiones de Claude Code (Remote Control +
  `SendMessage`); todo lo importante en un **buzón escrito y numerado** en una carpeta compartida, con
  confirmación «leído hasta #N».
- **Disciplina de git.** Una sesión programa y empuja; las demás traen con `--ff-only`, tienen el push
  desactivado y atan cada resultado de pruebas al commit que probaron.
- **Decide la persona.** Decisiones de producto, datos reales, despliegues, dinero y permisos nunca se
  deciden entre sesiones, y una sesión nunca hace por otra lo que a esa se le denegó.

Salió de un proyecto real: un PC con 8 GB de memoria programando y un Mac pasando la batería completa de
pruebas de extremo a extremo que en el PC no cabía.

## Estado
Versión 0.18.0 · empaquetada como plugin de Claude Code · probada en campo con **cinco sesiones en cuatro
equipos** (Windows 11, macOS 13 y Ubuntu) · batería de pruebas automáticas con `node --test`.

## Instalación
**Como plugin** (recomendado; se actualiza con `claude plugin update`). Este repositorio es su propio marketplace:

```
claude plugin marketplace add LV-webstudio/wassup
claude plugin install wassup-es@wassup    # Español
claude plugin install wassup@wassup       # Inglés
```

**A mano**, copia una de las dos variantes de idioma en tu carpeta de skills de usuario:

```
cp -r plugins/wassup-es/skills/wassup ~/.claude/skills/wassup    # Español
cp -r plugins/wassup/skills/wassup ~/.claude/skills/wassup       # Inglés
```

Después, en cada sesión de Claude Code, di **«wassup»** (o «lee el buzón», «habla con la otra sesión»).

## Montaje en 5 minutos
1. Un nombre y un papel para cada sesión (`pc` programa, `mac` prueba…).
2. Una carpeta compartida a la que lleguen todos los equipos (basta una carpeta SMB en la red local).
3. Dentro: un repositorio git *bare* si hay código, `buzon/` y un `ESTADO-<nombre>.md` por sesión.
4. Copia `plantillas/SINCRONIZACION.md` al repositorio como `docs/SINCRONIZACION.md` y rellena las tablas.
5. Activa Remote Control en todas las sesiones y comprueba con `ListAgents` que se ven.

Plantillas: `SINCRONIZACION.md` (reglas del proyecto), `BUZON.md`, `ESTADO.md`, `NOTAS-SESION.md` (arranque
de una sesión nueva).

## Qué código ejecuta
Wassup no tiene servidores MCP, ni procesos en segundo plano, ni hooks que se activen solos. Trae tres scripts
pequeños y legibles; nada está minificado ni se descarga:

| Script | Cuándo se ejecuta | Qué hace | Red |
|---|---|---|---|
| `scripts/wassup.mjs` (Node 18+, sin dependencias) | Solo cuando Claude lo lanza por Bash, con tus avisos de permiso habituales | Lee y escribe el buzón, los estados y `wassup.json` **dentro de la carpeta que indicas con `--root`** (o con `WASSUP_ROOT`, o la que tenga `wassup.json` desde la que lo lanzas); con `--commit auto` lee el commit actual con `git rev-parse`; `health` lanza órdenes del sistema de solo lectura (`vm_stat`, `sysctl`, `pmset` en macOS · una consulta CIM de PowerShell en Windows · `/proc` en Linux · `docker info` si hay Docker), nunca con permisos elevados, y escribe `salud-<yo>.json` solo con cifras (sin procesos, rutas ni usuarios; el equipo es un resumen corto de su nombre); `log` y `report` (solo si el proyecto enciende las incidencias) escriben `incidencias/<yo>.jsonl` y un `reporte-<fecha>.md` anónimo en esa carpeta y no envían nada | Ninguna |
| `scripts/despertar.mjs` (Node 18+, sin dependencias) | Solo cuando Claude lo ejecuta por Bash (modo despertar, §7 bis) · **solo en la edición Completa**, no va en la Básica | Lee tus conversaciones locales en `~/.claude/projects/` **solo para encontrar** la sesión con ese nombre y su carpeta (no copia ni envía nada) y abre una consola nueva con `claude --resume <id>`, sin las variables `CLAUDE_*` | Ninguna |
| `hooks/notify-windows.ps1` (PowerShell) | Solo si **tú** lo añades como hook `Notification` en tu configuración | Muestra un aviso local de Windows | Ninguna |
| `scripts/wassup-hooks.mjs` (Node 18+, sin dependencias) | Solo si **tú** lo añades como hook (ver «Hooks opcionales») | `acuse`, `ordenes`, `secretos`, `hora`: escriben solo en `ACUSES/` y `ORDENES/` de la carpeta común, o bloquean/amplían un mensaje; sin `--root` no hacen nada | Ninguna |
| `scripts/cuota.mjs` + `hooks/instalar-cuota.sh` / `.ps1` | Solo si **tú** ejecutas el instalador | Barra de estado: lee `rate_limits` del statusline y escribe `cuota.json` en la carpeta común; el instalador hace copia de `settings.json` y conserva un statusline existente | Ninguna |

Ninguno lee credenciales ni secretos del entorno; salvo `despertar.mjs`, que busca una sesión en tus propias conversaciones, ninguno lee ficheros fuera de la carpeta elegida. Ver también [PRIVACY.md](PRIVACY.md).

## Hooks opcionales

Ninguno se activa solo; los añades tú en tu `settings.json` (`<ruta>` = donde copiaste `scripts/`, `<común>` = la carpeta común).

| Hook | Evento | Qué hace |
|---|---|---|
| `node <ruta>/wassup-hooks.mjs acuse --root <común> --me <sesión>` | `UserPromptSubmit` o `SessionStart` | Por cada mensaje que te toca, deja `ACUSES/RECIBIDO-<emisor>-<n>-<yo>.txt` («RECIBIDO emisor#n»). El emisor ve lo pendiente con `sin-acuse --me <emisor>`. |
| `… ordenes --root <común> --me <sesión>` | `UserPromptSubmit` | Copia a `ORDENES/` cada orden que escribe el usuario: fecha, sesión, texto y una firma (hash de integridad, detecta ediciones; no autentica). Un secreto pegado se tapa. |
| `… secretos --root <común>` | `PreToolUse`, matcher `SendMessage` | Bloquea (sale 2 con motivo) mensajes con tokens, claves privadas o `password:`/`clave=`; reutiliza los patrones de `scrub`. |
| `… hora --root <común>` | `PreToolUse`, matcher `SendMessage` | Añade `[hora: AAAA-MM-DD HH:MM ±HH:MM]` (reloj del sistema) al final del mensaje, una sola vez. |

### Barra de cuota
`sh hooks/instalar-cuota.sh <común>` (Mac/Linux) o `powershell -File hooks\instalar-cuota.ps1 -Root <común>` (Windows). Copia `cuota.mjs` a `~/.claude/wassup/`, guarda una única copia original `settings.json.wassup-bak-<fecha>` (no crea otra al reinstalar) y pone el statusline; si ya tenías uno, lo conserva y lo sigue mostrando. Escribe `cuota.json` con `nivel`: **VERDE** (<70 % semanal y ritmo normal), **ÁMBAR** (≥70 % o ritmo ≥1,15), **ROJO** (≥85 % o ritmo ≥1,5), **NEGRO** (≥97 % semanal o ventana de 5 h casi llena). Ritmo = % gastado / % de semana transcurrida. Solo hay `rate_limits` con suscripción Claude.ai.

### Wassup Timing (opcional, apagado por defecto)
Una vista en vivo de las sesiones (estado, clase de actividad, subagentes, quién escribe a quién). Solo informa y solo necesita `node`. No se instala nada hasta que lo lanzas tú, y `--root` (ruta absoluta de la carpeta común) es obligatorio:
`node <skill>/timing/instalar-hooks.mjs --root <común> --sesion <nombre> --maquina <equipo> --proyecto <ruta del proyecto>` (guarda copia de la configuración previa; `--quitar` quita solo sus entradas). El hook escribe en `<común>/timing/` solo una lista blanca de campos (sin textos, rutas, URLs ni comandos). Formatos: `timing/formatos/LATIDO.md` y `EVENTOS.md`.

## Qué no es
Es una convención de trabajo, no una tecnología nueva. Si necesitas bloqueos de ficheros, un servidor de
mensajes con búsqueda u orquestación automática, mira los servidores de correo entre agentes basados en MCP
o las herramientas de orquestación; Wassup es la opción ligera para pocos equipos y con una persona al mando.

## Ediciones
Wassup tiene dos ediciones. La **Básica** (MIT, publicada en el repositorio público `LV-webstudio/wassup`) es el núcleo, `scripts/wassup.mjs`:
todo lo que se explica aquí funciona solo con él. La **Completa** la mantiene Shania Webstudio™ para sus propios
equipos y no es de código abierto: añade `scripts/wassup-completa.mjs` junto al núcleo (cerrojo por equipo y
lotes asumibles, el equipo despierto mientras se usa Wassup, avisos de errores a quien lo mantiene y el modo
despertar). El núcleo la carga solo si está instalada; sin ella, esas órdenes lo dicen y no escriben nada.

## Quién lo hace
Wassup lo hace **[Shania Webstudio](https://shaniawebstudio.com)** (Speccy81™), estudio de web e inteligencia
artificial. Las incidencias y las ideas son bienvenidas en GitHub.

## Marcas

Wassup™, Speccy81™, Shania™, Shania IA™, Shania CRM™ y Shania Webstudio™ son marcas de Shania Webstudio.
La licencia MIT cubre el código y los textos de este repositorio, no los nombres ni los logotipos.

## Licencia
MIT — ver [LICENSE](LICENSE). © 2026 Shania Webstudio (Speccy81).
