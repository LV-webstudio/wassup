# Changelog

Wassup comes in two editions. The **Basic** edition (MIT, this repository) is `scripts/wassup.mjs` on its own. The
**Full** edition (by Shania Webstudio, not open source) adds `scripts/wassup-completa.mjs` next to it; the core loads it through
its extension point when it is there. Items marked *(Full)* are only in the Full edition.

## 0.19.0 · 2026-12-08
- **Optional extras** (`scripts/wassup-extras.mjs`, both plugins): one-step start-up summary, live sessions
  (`sesiones.json`), warnings for sensitive commands (they only warn) and Claude usage per role and model.
- The quota level in the extras is the status line's and the guard is the quota gate (`cuota.puerta`, default 97);
  `cuota.fichero` is honoured and stale or broken data sets the guard.

## 0.18.0 · 2026-11-23
- **Self-hand-over rule** (order of the person in charge, 23-11-2026), in the SKILL (en §5 septies, es §5 octies):
  (a) every session has its self-hand-over scheduled on its machine (launchd · `systemd --user` · Task Scheduler) and
  dry-run tested; if not, it schedules it itself on start-up and tells the coordinator; (b) on reaching
  `relevo.umbralContexto` it finishes the task in progress (or writes it down in its delivery file), saves memory,
  retomar and deliveries, and always hands over before starting another task: never a new task above the threshold;
  (c) the new session closes the old one only if `relevo.cerrarVentana` allows it, and says «retomado»; (d) long work
  (batches, GPU, cloud machines, deployments) is launched detached from the session, with a log on disk (a launcher
  really died with the old session). One threshold only: no figures written in memories, hooks or documents.
- **`relevo autorrelevo`**: each session registers its scheduled task, platform and dry-run date in its own file
  `autorrelevo/<me>.json`; without `--tarea` it lists who is missing it (exit 1). **`status`** prints an
  «autorrelevo:» line and **`health --me`** warns when the team uses hand-overs (threshold set).
- **`relevo lanzar --retomar <f> [--de-verdad]`**: refuses (exit 1, with reasons) when the self-hand-over is not
  tested, the retomar is older than 20 min, there is unread mail, or a long process (gcloud, ssh, npm…, list in
  `relevo.procesosLargos`; MCP servers excluded) still hangs from the session; then launches the platform task
  (`launchctl kickstart` · `systemctl --user start` · `schtasks /run`). Dry by default. On Windows it warns about
  mapped drive letters (an elevated task needs UNC paths) and 8.3 short paths.
- **`cuota --puerta <limit>`**: common quota gate for crons, watchers and jobs: exit 0 go, 3 stop (weekly ≥ limit,
  5 h ≥ 99 %, data missing or older than `--max-min`, and with `--nube` also RED/BLACK). Reads `cuota.json` from the
  shared folder or the path in `wassup.json` `cuota.fichero` (no fixed paths).
- SKILL: «LAUNCHED/IN PROGRESS» only with proof (PID, task, VM state, log line; otherwise «ordered, not checked»);
  start-up list that really checks what is in progress; Windows extra (no heredocs into `py -`, long paths not 8.3,
  UNC in elevated tasks).
- SKILL (team proposals, second batch): a stale retomar (> 20 min) stops the self-hand-over with a clear notice, never
  silently (`relevo lanzar` says «retomar.md is N min old»); an order that interrupts another session asks for the
  state of what is interrupted, written in its retomar (`pausa --a-medias`); race tests: a test that passes only
  sometimes is worth nothing, run it 3 times in a row and mutate the code for the counter-test.
- *(Full)* **`enviar --rango <r> [--critico]`**: the current address from `VIGENTES/<r>.json`; critical or no live
  ref: a copy in the mailbox asking for a file ack. **`crons`**: recurring tasks in `VIGENTES/<r>.crons.json` (ignored
  by `vigentes`). **`arranque`**: crons to recreate and every LANZADA/EN CURSO line checked (pid alive or dead, proof
  to look at, or NO PROOF; exit 1).
- *(Full)* **`exportar --basica --destino <folder>`** (no `--root`) and `preparar-basica.mjs --destino`: the Basic
  edition in a folder outside the repo, with the existing checks plus a block list that is never published
  (`.wassup-bloqueo.txt`, git-ignored, or outside the repo), personal user paths, CRLF→LF (except .cmd/.bat), valid
  UTF-8 without mojibake and broken relative links.
- **Fixes from the independent QA of 23-11 (still 0.18.0):**
  - `cuota --puerta` reads two `cuota.json` formats: Wassup's (`semanal_pct`, `cinco_horas_pct`, `actualizado`) and the one
    of other status bars (`semanal`, `cinco_horas`, `leido` in epoch seconds or ms); `cinco_horas: null` is «no 5 h data»,
    not a stop. It still stops when the data is older than `--max-min` (`leido` only renews when a bar is painted).
  - `relevo autorrelevo --guion <file> [--guion-args "-Pid {pid}"]`: a self-hand-over script that finds its own claude by
    its ancestors (typical on Windows) cannot run as a scheduled task. `relevo lanzar --de-verdad` now runs it as a DIRECT
    CHILD of the session and gives it the session PID (`-Pid` for .ps1, positional for .sh/.mjs, `--pid <PID>` to force it).
    No fixed paths: the script is whatever the team registers.
  - `--probado` checks that the scheduled task (`launchctl print` · `systemctl --user cat` · `schtasks /query`) or the
    script exists on THIS machine; `relevo lanzar` checks it again (dry run too) and runs the command with `spawnSync`:
    task missing or launch failed = exit 1 and «NO lanzado», never «lanzado» with exit 0. A script with a
    `<script>.sha256` is refused when it changed since it was tested.
  - *(Full)* `exportar --basica` also flags internal assignment codes (`L-nnnn`, 3 to 5 digits; the L-000x examples are
    fine) and the repository no longer carries them in comments or tests. `herramientas/preparar-basica.mjs --fusionar
    <new.txt> --en <list.txt>` merges name lists.
  - *(Full)* `arranque` dry-tests the registered self-hand-over (task or script exists; its `.sha256` matches) and exits 1 if
    it does not; `relevo lanzar` counts render and servers (blender, comfyui, uvicorn, gunicorn, vite, jupyter) as long
    processes (team proposals 4 and 3).
  - SKILL (team proposals 1 to 3): the retomar keeps the current coordinator's ref and every hand-over announces it; a
    task split between two sessions has one owner per file from the start; before handing over, live background work
    (render, GPU, servers) is finished or the retomar says how to go on.
  - Small ones: `relevo autorrelevo` refuses a folder without `wassup.json` (BAJA-1); `wassup-completa.mjs` run by itself says
    it is a module and exits 2 (BAJA-2); the Timing test «un escritor que muere a media reescritura» no longer depends
    on the calendar day (it used a fixed 13-11 date and the hook rotates files of another UTC day: it failed from 14-11,
    in the base too) and a Timing test no longer uses a real Windows user name as an example path (BAJA-4, BAJA-6).
  - BAJA-3: the W-C2 test (names from the external list) walks only the files of the Basic edition when run from the Full
    repository (the Full tree carries the rank names by design).
  - Pending (BAJA-5): `relevo.umbralContexto` has to be set in the team's real `wassup.json` (the coordinator sets the figure).
- Tests: `scripts/v018.test.mjs` (20) and *(Full)* `scripts/completa-v018.test.mjs` (10).

## 0.17.3 · 2026-11-13
- **Timing hook, explicit folders again:** `--dir <heartbeats>`, `--eventos <folder>` and `--titulos <folder>` (the interface of
  the first hook, 14-10), with the sibling `eventos` and `titulos` folders by default; `--root` is not needed with `--dir`. So
  an installation that still runs the first hook can swap the FILE without touching anyone's hook settings. Same event
  format (checked against the 14-10 hook: same events for 19 inputs, same fields, sanitising, refresh and rotation).
- `principal(argv)` is exported, for a local wrapper that adds its own default folders (the child is always the hook itself).
- Tests: two more in `timing/test/robustez.test.mjs`.

## 0.17.2 · 2026-11-13
- **Timing: no event is lost when many hooks fire at once** (MEDIA-b failed on macOS: 36-39 of 40 written). Measured cause:
  the 2 s watchdog counted the child's Node START-UP (median 1.3 s, up to 2 s with 40 at once on macOS) and killed healthy
  children before they wrote; and a kill between `ftruncate` and `write` wiped lines other processes had already written
  in that second. Now the child signals when it has started and gets 2 s of WORK from then (10 s cap if it never signals);
  the tail is written first and trimmed after. A dead disk still returns 0 in ~2.1 s. A Worker thread was ruled out:
  `process.exit` hangs while a thread is blocked on the disk (measured).
- Measured on macOS: local disk 40/40 in every run; SMB share with up to 12-16 hooks at once, no losses. 40 at once on SMB
  still loses events (the locked section is ~90 ms over the network): a proposal for a waiting box is pending.
- Tests: two more in `timing/test/robustez.test.mjs`, both killed by the mutation that restores the old behaviour.

## 0.17.1 · 2026-11-13
- **`--root` worked out when missing** (it failed with «Falta --root» outside the shared folder): `WASSUP_ROOT`; else the
  current folder or a parent with `wassup.json`; else, with `--relevos`, the only sibling folder of RELEVOS that has
  `wassup.json`. Two or more candidates: no guess. `init` never guesses. Applies to every command that needs the
  shared folder, including *(Full)* `vigentes`, `nota`, `lint`, `estado` and `relevar`.
- Docs (README en/es, COMPLETA.md/FULL-EDITION.md): version 0.17, `despertar.mjs` Full only, the Full licence line and
  the internal `herramientas/` (from the coordinator's `licencia-readme-13-11`).
- Tests: three more in `scripts/completa-v017.test.mjs` (`deducirRoot`, the command line without `--root`, `init`).

## 0.17.0 · 2026-11-13
- *(Full)* **W1 · `relevar`:** opens the new session, waits for its «retomado» (its new line in `RELEVOS/VIGENTES/`,
  from another window) and only then closes the old window: by its TTY on macOS (HUP to that TTY, then the Terminal
  window only if it has one tab; never by title), by PID + process start time on Windows (a reused PID is never
  killed). No «retomado» within the wait: nothing is closed (exit 4). `--seco` prints the plan.
- *(Full)* **W2 · `vigentes`:** one file per session in `RELEVOS/VIGENTES/<rank>.json` (written with .tmp + rename,
  never a shared JSON); «caducada» after 2 h without a heartbeat.
- *(Full)* **W3 · `nota` and `lint`:** notes stamped with the clock time; future times (over 10 min ahead) and
  out-of-order notes are flagged.
- *(Full)* **W4 · `estado <commit|service>`:** is it already at 100 % in `PRODUCCION.md` (and the coordinator's
  resume file)? Check before asking for a QA or a deploy.
- **W5 · one-time codes** (section 5 septies of the Spanish SKILL.md, 5 sexies of the English one): an OAuth or sign-in code with no context is not used,
  not forwarded and not written down; tell the coordinator.
- **SKILL.md repaired:** three «`n» sequences had been turned into line breaks (`notify_when_idle`, `npm ci`,
  `node_modules`) in both languages; the Spanish one now starts from the one installed on the machines (it had the
  cloud-sessions section and the coded acknowledgements that the repository lacked).
- Tests: `scripts/completa-v017.test.mjs` (8). The 0.16 version test no longer pins «0.16.0».

## 0.16.0 · 2026-10-30
- **One hand-over threshold:** `relevo.umbralContexto` in `wassup.json` (tokens, an integer ≥ 10,000) is the only
  context figure at which a session saves its memory and hands over. `relevo umbral` prints it (`--json` too), and
  `relevo plan` and `status` show it; unset, they say so instead of inventing a number. Section 5 quater of both SKILL.md.
- **Team lessons** (section 5 quinquies, Spanish and English): one label per output, filters to the letter and count
  first, two-step alarms, never ask another session to do what you were denied, stop only your own processes, long
  scripts with the file-writing tool, counter-tests, look at the data before trusting a figure, percentiles on loaded
  machines, orphan processes, cost estimates ×2-3 with a floor, and pinned, not-brand-new dependencies.
- **No real names in the public tree:** a test fixture used the name of a real company; it is now «Cliente Ejemplo SL».
  New test: no name from an external list (`WASSUP_NOMBRES` or `~/.wassup/nombres-basica.txt`, never in the repo)
  appears in any tracked file; without the list, it is skipped and says so.
- **Team proposals of 30-10** (Basic; tests in `scripts/v016.test.mjs`, each with a counter-test that fails without it):
  - **W-C6 · bundles with their base:** `bundle crear` prints the base the receiver needs, `entrega --bundle` repeats
    it, and `bundle importar` checks it before anything else and names the missing one (ask for the full bundle).
    New `bundle crear --completo --rama r` (no base).
  - **W-C5 · free only what is yours:** `reserva tomar --pid N` stores the process and its working folder;
    `reserva liberar` stops only that PID, only if it is still in that folder (PIDs are reused), and asks for
    `--confirmo` where the folder cannot be read (Windows). Never a pattern.
  - **W-E1 · W-04 · a QA order carries its package:** `send --qa <file> --sha256 <s>` checks the file and its sha256
    and puts the path in the message; a QA order with no package gets a notice.
  - **W-03 · hearsay authorisations:** `send` warns when a message takes the authorisation of the person in charge for
    granted without «Autorización: la vi yo en mi ventana | me lo dicen».
  - **W-A1 · W-02 · who to write to:** `status` lists the current name and ref of each session from `alias.json`.
  - SKILL.md (both languages): the pieces above, and lessons for SMB shared folders (W-A2), orders that cite their file
    (W-04), authorisations (W-03), the machine's clock (W-E3) and four Windows pitfalls (W-05).
- Version 0.16.0 in the core, both plugin copies and the marketplace, with a test that keeps them equal.
- *(Full)* `herramientas/preparar-basica.mjs` also leaves out `scripts/timing-ui.test.mjs` (it tests an internal tool).
- Basic edition 0.16.0 cut from the Basic 0.12.1 (three-way merge, so its cleaned texts are kept).
- Tests: `node --test scripts/*.test.mjs scripts/hooks/*.test.mjs timing/test/*.test.mjs`.

## 0.15.0 · 2026-10-19 (senate of 19-10)
Teamwork pieces in the Basic edition (generic, no project data), each with its tests in `scripts/equipo.test.mjs`:
- **L1** message codes from a shared counter (`codigo`, `send --codigo`) · **F4/L3** session aliases and hand-overs:
  a message to an alias or an old ref reaches the current name (`alias`) · **L2** turn order, and closing the old
  window by tty only with an explicit `relevo.cerrarVentana` in the config (`relevo`).
- **P1** reminders that survive a hand-over (`recordatorio`) · **P2** authorisation phrases per window, expiring when
  the window is handed over (`frase`).
- **C2/P5** delivery notice with the diff and checked-or-not figures (`entrega`) · **C1/E6** bundles built locally,
  verified, sha256-checked after the copy, and imported to `refs/qa/<branch>` (`bundle`) · **F1** VIGENTE.md (`vigente`).
- **F2** queue whose items go OLD after 48 h (`cola`) · **F3** shared-resource reservations with owner and expiry
  (`reserva`) · **C6** clean priority change (`pausa`).
- **E1** DICTAMEN-<hash>.json and the deploy gate (`dictamen --puerta`) · **E2** e2e watchdog that stops a run on a
  burst of outages and marks it INVALID (`vigia`).
- **F6** `send` rejects relaxing a rule without the quoted, dated phrase of the person in charge · **F5** automatic
  acknowledgement (hook and `unread --acusar`); a written one only when the task changes.
- **Senate quick veto** (`senado`, templates `SENADO.md`/`SENATE.md`): a tie or 2 rounds without a majority suspends
  the vote and escalates it with a summary.
- **Atomic writes:** unique temp file and retries on EPERM/EBUSY/EACCES before giving up (shared folders over SMB).
- The Basic edition is still a single `scripts/wassup.mjs` (the new pieces live inside it).
- **`vigia` on Windows** (cross-review re-QA): the command is resolved with PATH and PATHEXT (`npx` works again), a
  `.cmd`/`.bat` shim runs through `cmd.exe` by its full path with its arguments escaped twice (the shim's `%*` reads
  the line again), and a command that cannot start exits cleanly with 127. `bundle importar` deletes its temporary
  copy on every error path.
- Cross review: `vigia` never uses a shell (DEP0190: arguments were joined unescaped); on Windows a `.cmd`/`.bat` goes
  through `cmd.exe /d /s /c` with every argument escaped · F6 also catches «an exception to the rule» and a false
  positive is confirmed with `send --no-relaja` (sent with a notice) · `bundle importar` no longer guesses the branch
  when the bundle carries several, and deletes its local copy · `node_modules` is linked as a junction on Windows.

## 0.14.0 · 2026-10-14
- **Wassup Timing** (optional, off by default; `timing/`, also inside both plugins): a live view of the sessions
  (`timing/ui/`), the heartbeat and event formats in both languages (`timing/formatos/` in Spanish,
  `timing/formats/` in English), `latido.mjs`, the hook `latido-hook.mjs` and the installer `instalar-hooks.mjs`.
  Whitelist of fields only (never texts, paths, URLs, commands or unknown recipients); events also carry `a` (receiving
  session, only if known) and `op` (`lee`/`escribe` inside the shared folder). Section 6 ter of the SKILL.md in both languages.
- **Safe by construction:** nothing is installed unless the user runs the installer, and `--root` (absolute path) is
  required (no default to the home folder, no relative paths); the hook without a shared folder writes nothing, always
  exits 0 with empty output and never takes more than 2 s even if the disk or a network path hangs (the work runs in a
  child process that is killed at 2 s). Event files are appended under a per-session lock (40 hooks at once: every line
  is valid JSON, none lost). `--quitar` removes only its own entries, so later changes to `settings.local.json` survive. Both programs start through a junction or symlink (real paths),
  need only `node` (no `bash`), read settings with a BOM or CRLF, write the heartbeat with a per-process temp file and
  tell the truth about the kept first backup on reinstall.
- `herramientas/preparar-timing-ui.mjs`: names and rules that are not generic live in an external `--reglas` file, never in the repo.
- Fix: `--lang es|en` is honoured by the error language even before `wassup.json` exists (a test depended on the system locale).
- Tests: `node --test scripts/*.test.mjs scripts/hooks/*.test.mjs timing/test/*.test.mjs`.

## 0.13.0 · 2026-10-12
- **Quota bar** (`scripts/cuota.mjs`, installers `hooks/instalar-cuota.sh` and `.ps1`, one step): reads `rate_limits` from the
  statusline and writes `cuota.json` in the shared folder (GREEN/AMBER/RED/BLACK by weekly % and pace). Backs up `settings.json`
  once and keeps an existing statusline running.
- **Optional hooks** (`scripts/wassup-hooks.mjs`, opt-in, nothing turns on by itself): `acuse` (RECEIVED note in `ACUSES/`
  and `sin-acuse`), `ordenes` (signed copy of the person's orders in `ORDENES/`), `secretos` (blocks keys and passwords in
  `SendMessage`, with the same patterns as `scrub`) and `hora` (system time added to each message).
- **Voice with turns** (`scripts/voz.mjs`): several sessions share one speaker and only one speaks at a time (a TURNO
  folder in the shared folder; a turn older than 40 s is taken as abandoned). No turn in 120 s: it does not speak and logs it.
  Quiet hours 23-8 unless `--emergencia`; cut at 30 s; log in `VOZ/registro-voz.txt`. Windows (System.Speech), macOS (`say`)
  and Linux (`spd-say`), with the text passed as data, never inside a shell command.
- **Loose hooks** (`scripts/hooks/`, opt-in): block keys in `SendMessage` (11 patterns, says the kind, never the value),
  system time and short id at the head of each message, «RECEIVED <id>» acknowledgement, and the person's ORDERS signed with
  HMAC (a local secret file) so another session can tell a real order from a colleague's request.
- **No hook returns «allow»**: the `hora` hook only warns by default; with `WASSUP_HORA=reescribir` it rewrites with «ask», so
  the permission question is still shown.
- Quota fixes: input with a BOM is read (and a warning if it is not JSON); a single backup of `settings.json`; `resets_at`
  accepts seconds, milliseconds and ISO 8601; the install message shows the real backup path.
- `wassup.mjs` exports `TOKEN_PATTERNS`, `PASSWORD_PATTERNS` and `findSecrets`.

## 0.12.1 · 2026-10-04
- The maker is now called **Shania Webstudio** (it was LV-Webstudio): README, licences, plugin manifests and
  file headers. The GitHub account and its URLs stay the same for now.
- README: a **Trademarks** note (the MIT licence covers the code, not the names or logos).

## 0.12.0 · 2026-10-03
Approved by the team's senate on 2026-10-02: improvements that help without adding a step to each message.
- **One version for everyone**: the mailbox carries «Wassup: <version>»; `send`, `health` and `status` warn when the
  shared folder mixes versions (locks and notices only work if every session has the same one). `send` says it once a day per
  session (and again if the mix changes), not on every message.
- **Network and shutdowns**: `red` writes this machine's private IPv4 and the time, both taken from the system (never
  typed), in my mailbox; `init` and `retomado` do it on their own; `red --apago HH:MM` announces a planned shutdown or
  restart. `status` shows them and marks «NO NEWS» after `config --latido` minutes (240) without network line, message
  or health. Physical interfaces win over virtual ones (VMs, containers, VPN). **Off by default**: it writes the private IP
  and the time in the shared folder, which may be synced to the cloud; `config --red on` turns it on for the whole project.
- **Decisions**: a subject starting with «decision:» marks a decision of the person in charge (literal quote); `unread`
  highlights it.
- **Hashes**: `huellas <folder>` writes HUELLAS.txt (sha256 of each file) or, if there is one, checks it (exit 1 on any
  change, missing or new file) and never rewrites it without `--sellar`. It reads in 1 MB blocks (big files do not load
  whole), says apart the lines that point outside the folder, and counts the symbolic links it does not follow.
- **Known warnings**: AVISOS.md in the shared folder (written by the coordinator, one «- » line each): `health` shows
  the lines that are new since that session last saw them.
- *(Full)* **Turns**: `turno pedir|dar|liberar|ver`, one heavy job at a time with a visible queue; only the coordinator
  grants it, one at a time, by number (no clocks compared between machines), and can take it back from a session that
  is down (`turno quitar`).
- *(Full)* **Watch**: `vigilar -- <command>` waits for the entry RAM without launching anything, samples every 10 s (half
  that below twice the cut) and, below the cut, kills the whole process tree (an emulator's JVM and orphaned grandchildren
  included, through the process group on macOS/Linux). RAM is measured exactly like `health` (vm_stat on macOS) and the
  default thresholds are health's (entry «tight» 2 GB, cut «minimum» 1 GB). If vigilar itself is interrupted (Ctrl-C,
  kill, terminal closed) it kills the tree first and exits 130/143/129. At the end it checks that no child is left
  alive and notes the run in the history (never the command). `--turno`: only with the turn. A commit whose hook runs
  tests goes inside it. Interactive commands (an editor, a prompt) do not belong inside vigilar.
- Mixed versions: a coordinator still on 0.11 that runs `config` drops the new keys (`red`, `latidoMin`): update the
  coordinator first.
- *(Full)* **Fix**: `awake` did not start (a missing import, and the watcher was launched from a file with no command
  line); now the core launches it. A real test covers it.
- `init --caps` refuses anything that looks like a credential: only names and «cred:<project>» with the project
  NAME (it accepted «cred:EXAMPLE-KEY-123»).
- *(Full)* Without the core, or with an older one, the Full edition says which core it needs (now ≥ 0.12.0)
  instead of a Node error; with an older core next to it, `--version` and the Basic commands keep working and only the
  Full commands say which core they need.

## 0.11.0 · 2026-10-02
- **Secrets never travel** (M51): `send` (subject, body, `--body-file`, expect) and `log` refuse an obvious secret
  (private keys, service-account JSON, GitHub/Slack/AWS/Google/Anthropic tokens and keys, JWTs, «password = …»
  assignments) and say the field, the line and the type, never the value. A Spanish ID (DNI/NIE, with its check
  letter) or an IBAN (with its check digits) only warns. `unread` and `status` point out what is already written in
  mailboxes and STATUS files (file and line), and `barrer <folder>` sweeps any folder with the same engine (exit 1
  on a secret). Commit and file hashes do not count.
- **Compacting with the memory in order** (M64): `compactar --memoria <folder>` refuses unless `retomar.md` is at
  most 30 minutes old, quotes the repository's current commit (without a repository the date is enough) and the
  memory sweep finds no secret (file and line, never the value); then it marks the session as «compacting» and
  tells the coordinator. `retomado` closes it. After 30 minutes without `retomado`, `remind` tells the coordinator
  and the session itself; `status` shows it.
- **«Proof:» when something is done** (M67): a message that says «done» (or «hecho», «feito», «fait», «fatto»,
  «erledigt»…) without a line starting with a proof label (Prueba, Proof, Prova, Preuve, Nachweis, Bewijs, Dowód)
  gets a notice; `config --prueba estricta` blocks it, `off` turns it off. Wassup's own automatic notices are not
  checked. In Dutch and Polish only the label is recognised, not the trigger words.
- **The machine is declared, never read** (M69): `init` needs `--maquina <name>` (your own name for the machine,
  never a person's) unless the mailbox already has one. The machine id is its short hash; Wassup no longer reads
  the system name.
- **Two editions**: the core is the Basic edition; the Full edition lives in its own module and is loaded only when
  present. Without it, its commands say so clearly and write nothing; help and `status` do not mention them.
- Examples in comments and tests are neutral (no customer names).
- **Upgrading from 0.9.x**: run `init --root <folder> --name <me> --maquina <machine>` once in every session (your
  mailbox has no machine yet, so `init` asks for it). The wake-mode helper (`despertar.mjs`) is no longer part of
  the Basic plugin: open a closed session by hand from its own folder, never with a bare `claude` launched from
  another session. Mailboxes, STATUS files and `wassup.json` are read as before.

- **Fixed before release**: the commands did nothing (and exited with 0) when the script was run through a
  symbolic link or a junction, for example macOS temporary folders (`/var` → `/private/var`) or a linked skills
  folder; the real paths are compared now.
- **Fixed before release**: `unread` of a session that is registered but has not run `init` yet no longer
  crashes, and `status` counts what is waiting for it (it said 0).
- *(Full)* Licence: the Full files and the plugin manifests now say so (`MIT AND LicenseRef-Wassup-Completa`, with
  `LICENSE-COMPLETA.md` inside each plugin); the Basic edition stays MIT.

## 0.10.0 · 2026-09-30
- **Mailbox, less friction** (asked by the coordinator and the Mac after a night of real use): `send` prints the
  line to paste in the direct notice, so the number quoted is the real one; `send --re N` checks that #N exists and
  was written to you, and with a single recipient marks it as read; `unread --resumen` (one line per message) and
  `show --de <session> --num N` (one message whole, no awk); `ack` lists what you have read that still expects an
  answer; dates carry the time zone (`+02:00`), older ones are still read as local time.
- **Manageable batches** (M24) *(Full)*: one lock per machine for heavy jobs (atomic, abandoned after 30 min or when
  its process is gone, never removed from a live session) and a runner that takes the lock, measures health before,
  during and after, writes the type, duration and result to the health history (never the command or paths) and
  releases the lock even on failure; the stable limit per task type; `status` shows the locks.
- Waiting for «ok» and measuring the repository disk *(Full)*; the **source of the load** by category (sync,
  containers, browser, dev tasks, system), never process names.
- **Wassup errors to the maintainer** (M25, opt-in) *(Full)*: sanitised, once per 24 h per error, and not sent at
  all when the filter had to hide something.
- The guide asks for `--body-file` in zsh.
- **Machine awake while Wassup is in use** (the user's rule, M36) *(Full)*: keeps screen and machine awake through a
  background watcher (`caffeinate -dimsu`, `SetThreadExecutionState` renewed every 60 s, `systemd-inhibit`), never
  changing power settings; `status` shows «awake: yes/no» and `init`/`health` remind when it is off.
- `config` prints readable lines in the project language.

## 0.9.2 · 2026-09-30
- The rest of what the user reads in the project language: the `status` line (`último` / `sin leer`,
  `compartida`) and the `init` and `register` confirmations (`coordinadora`, `sesiones`) in Spanish projects.

## 0.9.1 · 2026-09-29
- Found by the coordinator on the first real run: the `health` line says when this sample differs from the
  state (hysteresis: it changes after two samples in a row); `config` shows `incidents: on|off` and `status` tells
  whether incidents are on; `config` and `register` without `--by` say that `--by` is missing.
- **Errors in the project language** (the user's rule: everything the user reads, in Spanish): the 36 script errors
  exist in Spanish and English; the CLI prints them in the language of `wassup.json` (`--root`), else `WASSUP_LANG`,
  else the system language. `WassupError.message` stays in English for scripts and tests.

## 0.9.0 · 2026-09-29
- **Resources** (`wassup.mjs health`, SKILL §5b / §5 bis): measures available RAM (`vm_stat` on macOS), swap,
  load per core, repo and shared-folder disk, temperature (best effort, never elevated) and the Docker VM; writes
  `health-<me>.json` (figures only) and exits 0 ok · 1 tight · 2 saturated. Hysteresis (two samples in a row),
  one `[resources] saturated` / `[resources] ok` notice per episode and per machine, `--busy`/`--needs`/`--watch`.
  Thresholds in `wassup.json` (`config --ram-min --ram-tight --load-max --disk-repo-min --disk-shared-min
  --free-remind`).
- **Capabilities** (`init --caps "playwright, cred:<project>"`): one line in your own mailbox, shown by `status`.
- `status` shows state, "free N min", RAM, shared disk, heavy job and capabilities. The coordinator's `remind`
  adds "free with resources" and "imbalance" (never for deploys or production); a saturated session gets twice
  the patience. `--version`.
- **Incidents and reports** (`wassup.mjs log` / `report`, SKILL §5c / §5 ter), opt-in per project
  (`config --incidents on`): each session appends to its own `incidents/<me>.jsonl` (schema
  `wassup-incidencia/1`, 9 types, e-mails, phones, tokens and absolute paths removed, 90 days). `report` writes an
  anonymised `report-<date>.md` (`--retro`, `--issue`) for the user to read; nothing is ever sent.

## 0.8.2 · 2026-09-29
- **Sharing out work, "free" and resources** (SKILL §5b / §5 bis), guide only: write "free" when a task ends;
  one capabilities line in your own mailbox (never secrets); the coordinator hands work to a free session before
  doing it itself or launching its own agent (never production or credential-bound work); check available
  memory and disk before anything heavy (`vm_stat` on macOS, not `os.freemem()`), and send
  `[resources] saturated` instead of launching it. The `w health` command comes in 0.9.0.

## 0.8.1 · 2026-09-29
- **Permissions when launching a task** (SKILL §3e / §3 quinquies): list the sensitive actions a task may need,
  ask the user once which ones they authorise for the session, propose the narrowest permission rule (the user
  applies it, or asks for it to be written to the project's `settings.local.json`, never the global one), and
  never retry or hand to another session what the permission classifier denied. Done before the user leaves.
- Quote a mailbox message with the number `send` returns, never one worked out before sending.

## 0.8.0 · 2026-09-29
- **Offers of help by workload** (`wassup.mjs assist`, SKILL §3d / §3 quater): with the same load as the
  reminders, a nearly free session (load ≤ 2) sees which ones are overloaded (load ≥ 6) and offers to take
  work off them, at most once every 2 hours per session (`assist-<me>.json`). The overloaded one decides and
  writes in its own mailbox which task and files change owner: one writer per file still holds.
- `config --assist-min --assist-own --assist-cooldown` (coordinator).

## 0.7.1 · 2026-09-29
- Found by a second session on the first real run: "I expect from you: nothing" no longer counts as a request;
  `remind --close-all` closes everything pending when moving a mailbox from before 0.7 (answers there did not
  quote the number); `--agent` accepts several names separated by `|`, because a session's ListAgents name
  depends on the machine (its `/rename` name locally, its title over Remote Control).

## 0.7.0 · 2026-09-29
- **Reminders by waiting time × workload** (`wassup.mjs remind`, SKILL §3c / §3 ter). A message is pending
  until the recipient **answers** it (when it carries "I expect from you") or **reads** it (when it does not).
  The threshold is `base × (1 + load/5)` minutes, capped at `max` (60 and 480 by default), where load is the
  recipient's unread messages plus the answers others expect from them: the busier a session, the more
  patience. Notices at 1×, 2× and 4× the threshold.
- Two modes, set by the coordinator with `wassup.mjs config`: `escalate` (default; the 3rd notice goes to the
  person) and `auto` (every notice is a direct reminder; the person is never bothered).
- `send --re 4,6` writes "In reply to: #4, #6"; hand-written lines starting with "re …#n" also count.
- Given notices are kept in `reminders-<me>.json` (one writer, as always), so none is repeated.

## 0.6.0 · 2026-09-29
- **Wake mode** (§7 bis, `scripts/despertar.mjs`): one session opens another that is closed, in a new console, resuming its conversation by name or id, with the `CLAUDE_*` variables removed (otherwise the new one is a child session that saves no transcript and nobody can reach). Tested on Windows waking a real closed session.
- `despertar.mjs` only opens a session that is **named** that (`/rename` or a saved ListAgents name). If the name only appears inside other conversations it lists them and exits with code 3 asking for `--id` (opening the wrong session is worse than none); code 2 suggests `/rename` when nothing matches. Folder paths are passed safely on macOS (`quoted form of`) and Linux (as the terminal cwd). Both plugins accept `--name`/`--dry-run` and `--nombre`/`--prueba`. Tested on Windows 11 and, dry-run, on macOS 13.7 by a second session.

## 0.5.3 · 2026-09-29
- A README inside each plugin folder (English in `wassup`, Spanish in `wassup-es`) so each directory listing shows its own language; banner and links use absolute GitHub URLs.
- README section "What code it runs".

## 0.5.2 · 2026-09-29
- Privacy notice (`PRIVACY.md`: Wassup collects no data) and support, documentation and privacy links in both plugin manifests.

## 0.5.1 · 2026-09-29
- Plugin icon (`.claude-plugin/icon.png`, 512×512) and README banner (`assets/banner.jpg`).

## 0.5.0 · 2026-09-29
- Packaged as a Claude Code plugin. This repository is its own marketplace (`wassup`) with two plugins:
  `wassup` (English) and `wassup-es` (Spanish).
- `claude plugin validate --strict` passes for the marketplace and both plugins.
- The Windows notification hook ships with the skill but is **not** registered automatically.
- New test: the plugin copies of the script and hook must match the sources, and versions must agree (15 tests).

## 0.4.0 · 2026-09-28
- Field test with three sessions on two machines (Windows 11 + macOS 13).
- "Read up to #N" now means "reviewed up to #N"; round-trip check of session names; advice to restart
  long-running sessions after updating Claude Code.

## 0.3.0 · 2026-09-28
- `wassup.mjs` script (Node 18+, no dependencies): `init`, `register`, `send`, `unread`, `wait`, `ack`, `status`.
- Native Windows notifications (`hooks/notify-windows.ps1`).

## 0.2.0 · 2026-09-28
- Templates (sync rules, mailbox, status, session notes) in English and Spanish.

## 0.1.0 · 2026-09-28
- First version: one writer per file, direct channel over Remote Control and a numbered mailbox.
