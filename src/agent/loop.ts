import { readFile } from "node:fs/promises"
import path from "node:path"
import type { Bloque, LlmAdapter, Mensaje } from "../llm/adapter.ts"
import { normalizarNombre } from "../oc/util.ts"
import { definiciones, ejecutar } from "../tools/registry.ts"

export type MensajeChat = { role: "user" | "assistant"; content: string; needsConfirmation?: boolean }
export type LlamadaVisible = { nombre: string; args: unknown; ok: boolean; resultado: string }
export type Turno = { reply: string; toolCalls: LlamadaVisible[]; needsConfirmation: boolean }

const MAX_ITER = Number(process.env.AGENT_MAX_ITER ?? 25)
/** Presupuesto del turno, por debajo de los 60 s de maxDuration en Vercel. */
const PRESUPUESTO_MS = 50_000
const MINIMO_POR_LLAMADA_MS = 5_000

const AFIRMATIVO = /\b(si|confirmo|confirmado|confirma|confirmar|adelante|procede|de acuerdo|ok|dale|aprobado)\b/
const NEGATIVO = /\b(no|cancela|cancelar|espera|todavia no)\b/

/** CA3: solo cuenta como confirmación un sí explícito justo después de una pregunta de confirmación. */
export function hayConfirmacionHumana(mensajes: MensajeChat[]): boolean {
  const ultimo = mensajes.at(-1)
  const anterior = mensajes.at(-2)
  if (ultimo?.role !== "user" || anterior?.role !== "assistant" || !anterior.needsConfirmation) return false
  const texto = normalizarNombre(ultimo.content)
  return AFIRMATIVO.test(texto) && !NEGATIVO.test(texto)
}

async function promptSistema(directory: string): Promise<string> {
  const [comportamiento, conocimiento] = await Promise.all([
    readFile(path.join(directory, "agent", "prompt.md"), "utf8"),
    readFile(path.join(directory, "src", "knowledge", "ordenes-compra.md"), "utf8"),
  ])
  return `${comportamiento}\n\n# Conocimiento del proceso\n\n${conocimiento}`
}

/** Estado de confirmación derivado de los resultados de herramientas, no del texto del modelo. */
function actualizarPendiente(pendiente: boolean, nombre: string, salida: string): boolean {
  const r = JSON.parse(salida) as { ok: boolean; data?: { apta?: boolean; confirmaciones?: unknown[] }; error?: string }
  if (nombre === "oc_validar" && r.ok) return r.data?.apta === true && (r.data.confirmaciones?.length ?? 0) > 0
  if (nombre === "oc_crear") return !r.ok && /requiere confirmaci/i.test(r.error ?? "")
  return pendiente
}

export async function ejecutarTurno(llm: LlmAdapter, historial: MensajeChat[], ctx: { directory: string; sessionId: string }): Promise<Turno> {
  const inicio = Date.now()
  const confirmacionHumana = hayConfirmacionHumana(historial)
  const mensajes: Mensaje[] = [
    { rol: "sistema", texto: await promptSistema(ctx.directory) },
    ...historial.map((m): Mensaje =>
      m.role === "user" ? { rol: "usuario", bloques: [{ tipo: "texto", texto: m.content }] } : { rol: "asistente", bloques: [{ tipo: "texto", texto: m.content }] },
    ),
  ]
  const herramientas = definiciones()
  const toolCalls: LlamadaVisible[] = []
  let pendiente = false
  let textos: string[] = []

  for (let i = 0; i < MAX_ITER; i++) {
    const restante = PRESUPUESTO_MS - (Date.now() - inicio)
    if (restante < MINIMO_POR_LLAMADA_MS) {
      textos.push("Se agotó el tiempo de este turno. Las llamadas de arriba son lo que alcancé a hacer; pídeme continuar para completar el resto.")
      break
    }
    let r
    try {
      r = await llm.enviar(mensajes, herramientas, { timeoutMs: restante })
    } catch (e) {
      // CA5: el error se muestra en claro y se conservan las herramientas ya ejecutadas.
      const motivo = e instanceof Error ? e.message : "Error inesperado del proveedor LLM."
      textos.push(`No pude completar el turno: ${motivo}${toolCalls.length ? " Las llamadas ya ejecutadas se muestran arriba." : ""}`)
      break
    }
    mensajes.push({ rol: "asistente", bloques: r.bloques, crudo: r.crudo })
    textos = r.bloques.flatMap((b) => (b.tipo === "texto" && b.texto.trim() ? [b.texto] : []))
    if (r.fin === "rechazo") return { reply: "El proveedor LLM rechazó la solicitud. Reformúlala e intenta de nuevo.", toolCalls, needsConfirmation: false }
    if (r.fin !== "herramientas") break

    const resultados: Bloque[] = []
    for (const b of r.bloques) {
      if (b.tipo !== "herramienta") continue
      let entrada = b.entrada
      let nota = ""
      if (b.nombre === "oc_crear" && (entrada as { confirmado?: unknown })?.confirmado === true && !confirmacionHumana) {
        entrada = { ...(entrada as object), confirmado: false }
        nota = " (confirmado=true ignorado: el usuario no ha confirmado explícitamente en su último mensaje)"
      }
      const salida = await ejecutar(b.nombre, entrada, ctx)
      pendiente = actualizarPendiente(pendiente, b.nombre, salida)
      const ok = (JSON.parse(salida) as { ok: boolean }).ok
      toolCalls.push({ nombre: b.nombre, args: entrada, ok, resultado: salida.slice(0, 400) + nota })
      resultados.push({ tipo: "resultado", id: b.id, contenido: salida + nota, error: !ok })
    }
    mensajes.push({ rol: "usuario", bloques: resultados })
    if (i === MAX_ITER - 1) textos.push(`Alcancé el tope de ${MAX_ITER} pasos en este turno. Arriba está lo que hice; falta completar el resto.`)
  }

  const reply = textos.join("\n\n").trim() || "No obtuve una respuesta del modelo. Intenta de nuevo."
  return { reply, toolCalls, needsConfirmation: pendiente }
}
