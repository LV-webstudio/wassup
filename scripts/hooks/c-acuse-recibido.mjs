#!/usr/bin/env node
// (c) UserPromptSubmit: cuando llega un mensaje de otra sesión (<cross-session-message …>), apunta el acuse
// «RECIBIDO <id>» en un registro y le recuerda a Claude que conteste con ese acuse.
// El id es el de la cabecera de (b) si viene; si no, se calcula del remitente y el texto.
// Registro: $WASSUP_ACUSES (carpeta) → acuses-AAAA-MM-DD.log, una línea por mensaje. Sin carpeta, solo el recordatorio.
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { esPrincipal, horaSistema, idMensaje, leerEntrada, salir } from './comun.mjs';
import { RE_CABECERA } from './b-hora-sendmessage.mjs';

const RE_MSG = /<cross-session-message\b([^>]*)>([\s\S]*?)<\/cross-session-message>/g;
const attr = (s, n) => (s.match(new RegExp(`${n}="([^"]*)"`)) ?? [])[1] ?? '';

/**
 * F5 (senado 19-10): el acuse de recibo es automático; el ESCRITO, de una línea con el plan, solo cuando el mensaje
 * cambia el encargo (lo pide «Acuse», un URGENTE o BLOQUEANTE, o un cambio de orden). Misma regla que
 * pideAcuseEscrito() de wassup.mjs (los hooks van sueltos, sin importar el núcleo).
 */
export function pideAcuseEscrito(texto) {
  const t = String(texto ?? '');
  if (/\bsin acuse\b/i.test(t)) return false;
  return /\bacuse\b|\bURGENTE\b|\bBLOQUEANTE\b|antes que|por delante|deja (los?|las?|el|la)\b|para (y|ya)\b|cambia(r)? (de )?(tarea|prioridad|orden)/i.test(t);
}

/** Mensajes de otras sesiones que trae el prompt: [{de, id, escrito}]. */
export function mensajesEntrantes(prompt) {
  const out = [];
  for (const [, attrs, cuerpo] of String(prompt ?? '').matchAll(RE_MSG)) {
    const de = attr(attrs, 'from-name') || attr(attrs, 'from');
    const texto = cuerpo.trim();
    const id = (texto.match(RE_CABECERA) ?? [])[1] ?? idMensaje(de, texto);
    out.push({ de, id, escrito: pideAcuseEscrito(texto) });
  }
  return out;
}

export function decidir(entrada, { carpeta = process.env.WASSUP_ACUSES, d = new Date() } = {}) {
  const msgs = mensajesEntrantes(entrada?.prompt);
  if (!msgs.length) return null;
  if (carpeta) {
    try {
      mkdirSync(carpeta, { recursive: true });
      const dia = d.toISOString().slice(0, 10);
      appendFileSync(join(carpeta, `acuses-${dia}.log`), msgs.map((m) => `${horaSistema(d)}\tRECIBIDO ${m.id}\tde ${m.de}\n`).join(''));
    } catch { /* el registro es un extra: nunca bloquea */ }
  }
  const lista = msgs.map((m) => `RECIBIDO ${m.id} (de ${m.de})`).join('; ');
  const escritos = msgs.filter((m) => m.escrito);
  const extra = escritos.length
    ? ` Cambia el encargo en ${escritos.map((m) => m.id).join(', ')}: contesta además con un acuse escrito de una línea con tu plan.`
    : ' Ninguno cambia el encargo: basta el RECIBIDO, sin acuse escrito aparte.';
  return {
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      additionalContext: `Wassup: acuse automático ${lista}. En la primera línea de tu respuesta a cada remitente pon «RECIBIDO <id>».${extra}`,
    },
  };
}

if (esPrincipal(import.meta.url)) salir(decidir(await leerEntrada()));
