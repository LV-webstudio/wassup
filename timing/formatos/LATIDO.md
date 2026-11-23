# Latido de cada sesión · formato v1 (Wassup Timing)

Cada sesión deja UN fichero con su estado: `<carpeta-compartida>/timing/latidos/<sesion>.json`. Lo lee la vista de Wassup Timing. No hay red ni servidor: es la carpeta compartida de Wassup.

| Ejemplo de equipo | Carpeta compartida de ejemplo |
|---|---|
| Windows | `D:\proyecto-compartido\timing\latidos\` |
| macOS | `/Volumes/proyecto-compartido/timing/latidos/` |
| Linux | `/mnt/proyecto-compartido/timing/latidos/` |

## Formato (un campo de más = latido descartado ENTERO)
```json
{ "sesion": "sesion-a", "maquina": "PC", "titulo": "Revisión de la pantalla de pagos", "estado": "en_curso", "hora": "2026-10-14T00:30:00Z" }
```
- Un campo que no esté en esta lista hace que se descarte el latido ENTERO (en los eventos, en cambio, solo se descarta ese campo). El campo `sub` es solo de los eventos: en el latido no existe.
- **Obligatorios:** `sesion` (letras, números o guion; el nombre del fichero), `maquina` (texto corto: PC, Mac, Portátil…), `titulo` (el título de la TAREA, como mucho 120 caracteres), `estado` y `hora` (ISO 8601 en UTC, con la Z).
- **`estado`:** `en_curso` · `esperando_titular` (espera al titular, es decir, a la persona responsable del proyecto) · `esperando_turno` · `esperando_recurso` (memoria, cuota, otra máquina) · `cortada` · `hecho`.
- **Opcionales:** `tipoTarea` (texto corto), `unidadesHechas` y `unidadesTotal` (números, para la barra) y `esperaTurnoSeg` (entero, segundos).
- **NADA de datos personales** en el título: ni nombres de particulares, ni correos, ni teléfonos, ni direcciones. La vista tapa con «[oculto]» los correos, teléfonos y documentos de identidad que se cuelen, pero eso es la red de seguridad, no la norma. Sin comillas dobles en el título (rompen el JSON del ejemplo de shell).

## Cuándo se escribe
- Al **empezar** una tarea, al **cambiar de estado** (por ejemplo, cuando se queda esperando a la persona responsable) y al **terminarla** (`hecho`).
- Y, mientras dure, **al menos cada 20 minutos**. Con más de **30 minutos** sin latido, la vista enseña esa sesión como «sin datos».
- Con los hooks instalados (`instalar-hooks.mjs`) se escribe solo; a mano solo hace falta si no se instalan.
- Se sobrescribe siempre el mismo fichero (uno por sesión). Primero se escribe en `.tmp` y luego se renombra, para que nadie lea un fichero a medias.

## El título
No sale del chat (podría llevar datos de terceros): se lee de `<carpeta-compartida>/timing/titulos/<sesion>.txt` (primera línea), que la sesión cambia al cambiar de tarea.

## Una línea para escribirlo a mano
**Con el script (cualquier sistema):**
```
node latido.mjs --root <carpeta-compartida> --sesion sesion-a --maquina PC --titulo "Revisión de la pantalla de pagos" --estado en_curso [--hechas 3 --total 8]
```
(`--hechas` y `--total` escriben `unidadesHechas` y `unidadesTotal`.)

**Windows (PowerShell):**
```powershell
$d='D:\proyecto-compartido\timing\latidos'; $s='sesion-a'; $l=[ordered]@{sesion=$s;maquina='PC';titulo='Revisión de la pantalla de pagos';estado='en_curso';hora=(Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')}; [IO.File]::WriteAllText("$d\$s.json.tmp", ($l|ConvertTo-Json -Compress), [Text.UTF8Encoding]::new($false)); Move-Item -Force "$d\$s.json.tmp" "$d\$s.json"
```

**macOS o Linux (zsh/bash):**
```sh
d=/Volumes/proyecto-compartido/timing/latidos; s=sesion-a; printf '{"sesion":"%s","maquina":"Mac","titulo":"%s","estado":"%s","hora":"%s"}\n' "$s" "Revisión de la pantalla de pagos" "en_curso" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$d/$s.json.tmp" && mv -f "$d/$s.json.tmp" "$d/$s.json"
```
