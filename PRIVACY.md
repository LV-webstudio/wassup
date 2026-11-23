# Privacy · Wassup

*[Español más abajo](#privacidad--wassup)*

Wassup collects **no data**. It has no server, no analytics and no telemetry, and it makes no network requests.

- Everything it writes (mailboxes, status files, `wassup.json`) stays in the folder **you** choose, on your
  own machines or network share.
- Messages between sessions use Claude Code's own cross-session messaging. Between machines they travel
  through Anthropic's servers under Anthropic's terms; Wassup adds nothing to that.
- The optional Windows notification script only shows a local desktop notification.
- Wake mode (`despertar.mjs`) reads your local Claude Code conversation files only to find a session by name; it copies and sends nothing.
- Incidents (`log`/`report`) are off unless the project turns them on. They stay in your folder, are filtered
  (no e-mails, phone numbers, tokens or absolute paths), are deleted after 90 days, and are never sent: you
  decide whether to share a report, by hand.

- Wassup Timing (optional, off by default) writes, in the shared folder only, a heartbeat per session and event lines
  made of a fixed whitelist of fields (time, session, kind of event, tool name, file extension, a 6-character hash
  of the subagent, a known session name, "reads"/"writes"). It never stores texts, paths, URLs, commands or recipients
  that are not a known session. Task titles come from a file the person writes, with e-mails, phones and ID
  numbers masked. No network. The Timing view (`timing/ui/panel.js`) makes one local request: when the page is served
  over http(s) it does a `fetch` of the relative address `../salida/panel.json` (the status file generated on your
  own machine, next to the page); when opened as a local file it loads `../salida/panel.js` instead. Both are read
  from the same place the page itself comes from, carry only a timestamp as a cache-buster, send no data and nothing
  leaves your machine.

Shania Webstudio does not receive, store or process any information from people who use Wassup.
Questions: open an issue at https://github.com/LV-webstudio/wassup/issues

---

# Privacidad · Wassup

Wassup **no recoge ningún dato**. No tiene servidor, ni analítica, ni telemetría, y no hace peticiones de red.

- Todo lo que escribe (buzones, estados, `wassup.json`) se queda en la carpeta que **tú** eliges, en tus
  equipos o en tu carpeta compartida.
- Los mensajes entre sesiones usan la mensajería propia de Claude Code. Entre equipos pasan por los servidores
  de Anthropic con sus condiciones; Wassup no añade nada.
- El script opcional de avisos de Windows solo muestra una notificación local.
- El modo despertar (`despertar.mjs`) lee tus conversaciones locales de Claude Code solo para encontrar una sesión por su nombre; no copia ni envía nada.
- Las incidencias (`log`/`report`) están apagadas salvo que el proyecto las encienda. Se quedan en tu carpeta,
  pasan un filtro (sin correos, teléfonos, tokens ni rutas absolutas), se borran a los 90 días y nunca se
  envían: compartir un reporte lo decides tú, a mano.

- Wassup Timing (opcional, apagado por defecto) escribe, solo en la carpeta compartida, un latido por sesión y líneas
  de eventos con una lista blanca fija de campos (hora, sesión, clase de evento, nombre de herramienta, extensión de
  fichero, un hash de 6 caracteres del subagente, el nombre de una sesión conocida, «lee»/«escribe»). Nunca guarda
  textos, rutas, URLs, comandos ni destinatarios que no sean una sesión conocida. Los títulos de tarea salen de un
  fichero que escribe la persona, con correos, teléfonos y documentos de identidad tapados. Sin red. La vista de Timing (`timing/ui/panel.js`) hace una sola petición local:
  cuando la página se sirve por http(s) hace un `fetch` de la dirección relativa `../salida/panel.json` (el fichero de
  estado generado en tu propio equipo, junto a la página); abierta como fichero local carga `../salida/panel.js`. Ambos
  se leen del mismo sitio del que viene la propia página, solo llevan una marca de hora para evitar la caché, no envían
  datos y nada sale de tu máquina.

Shania Webstudio no recibe, guarda ni trata ninguna información de quien usa Wassup.
Dudas: abre una *issue* en https://github.com/LV-webstudio/wassup/issues
