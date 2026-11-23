# Heartbeat of each session · format v1 (Wassup Timing)

Each session leaves ONE file with its state: `<shared-folder>/timing/latidos/<sesion>.json`. The Wassup Timing view reads it. There is no network and no server: it is Wassup's shared folder.

Note: field names, `estado` values, file names and folder names (`latidos`, `titulos`, `latido.mjs`...) stay in Spanish on purpose, because they are the format itself and the hook and the view read them as written.

| Example machine | Example shared folder |
|---|---|
| Windows | `D:\proyecto-compartido\timing\latidos\` |
| macOS | `/Volumes/proyecto-compartido/timing/latidos/` |
| Linux | `/mnt/proyecto-compartido/timing/latidos/` |

## Format (one extra field = the WHOLE heartbeat is discarded)
```json
{ "sesion": "sesion-a", "maquina": "PC", "titulo": "Review of the payments screen", "estado": "en_curso", "hora": "2026-10-14T00:30:00Z" }
```
- A field that is not in this list makes the WHOLE heartbeat be discarded (for events, by contrast, only that field is discarded). The `sub` field belongs to events only: it does not exist in the heartbeat.
- **Required:** `sesion` (letters, numbers or hyphen; the file name), `maquina` (short text: PC, Mac, Laptop...), `titulo` (the TASK title, at most 120 characters), `estado` and `hora` (ISO 8601 in UTC, with the Z).
- **`estado`:** `en_curso` (in progress) · `esperando_titular` (waiting for the person in charge of the project) · `esperando_turno` (waiting for its turn) · `esperando_recurso` (waiting for a resource: memory, quota, another machine) · `cortada` (cut off) · `hecho` (done).
- **Optional:** `tipoTarea` (short text), `unidadesHechas` and `unidadesTotal` (numbers, for the progress bar) and `esperaTurnoSeg` (integer, seconds).
- **NO personal data** in the title: no names of private individuals, no emails, no phone numbers, no addresses. The view masks with "[oculto]" any emails, phone numbers and ID numbers that slip in, but that is a safety net, not the rule. No double quotes in the title (they break the JSON in the shell example).

## When to write it
- When a task **starts**, when its **state changes** (for example, when it is left waiting for the person in charge) and when it **ends** (`hecho`).
- And, while it lasts, **at least every 20 minutes**. With more than **30 minutes** without a heartbeat, the view shows that session as "no data".
- With the hooks installed (`instalar-hooks.mjs`) it is written automatically; by hand it is only needed if they are not installed.
- The same file is always overwritten (one per session). It is first written to `.tmp` and then renamed, so nobody reads a half-written file.

## The title
It does not come from the chat (it could carry third-party data): it is read from `<shared-folder>/timing/titulos/<sesion>.txt` (first line), which the session changes whenever it changes task.

## A one-liner to write it by hand
**With the script (any system):**
```
node latido.mjs --root <shared-folder> --sesion sesion-a --maquina PC --titulo "Review of the payments screen" --estado en_curso [--hechas 3 --total 8]
```
(`--hechas` and `--total` write `unidadesHechas` and `unidadesTotal`.)

**Windows (PowerShell):**
```powershell
$d='D:\proyecto-compartido\timing\latidos'; $s='sesion-a'; $l=[ordered]@{sesion=$s;maquina='PC';titulo='Review of the payments screen';estado='en_curso';hora=(Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')}; [IO.File]::WriteAllText("$d\$s.json.tmp", ($l|ConvertTo-Json -Compress), [Text.UTF8Encoding]::new($false)); Move-Item -Force "$d\$s.json.tmp" "$d\$s.json"
```

**macOS or Linux (zsh/bash):**
```sh
d=/Volumes/proyecto-compartido/timing/latidos; s=sesion-a; printf '{"sesion":"%s","maquina":"Mac","titulo":"%s","estado":"%s","hora":"%s"}\n' "$s" "Review of the payments screen" "en_curso" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$d/$s.json.tmp" && mv -f "$d/$s.json.tmp" "$d/$s.json"
```
