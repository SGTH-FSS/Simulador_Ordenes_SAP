import { z } from "zod"
import { ejecutarTurno } from "../../../agent/loop.ts"
import { AnthropicAdapter } from "../../../llm/anthropic.ts"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_MENSAJES = Number(process.env.AGENT_MAX_MESSAGES ?? 40)

const Cuerpo = z.object({
  sessionId: z.string().min(1).max(100),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(8000),
        needsConfirmation: z.boolean().optional(),
      }),
    )
    .min(1),
})

const respuesta = (reply: string, status = 200) => Response.json({ reply, toolCalls: [], needsConfirmation: false, error: true }, { status })

export async function POST(req: Request): Promise<Response> {
  let datos: unknown
  try {
    datos = await req.json()
  } catch {
    return respuesta("El cuerpo de la solicitud no es JSON válido.", 400)
  }
  const r = Cuerpo.safeParse(datos)
  if (!r.success) return respuesta("La solicitud no tiene el formato esperado.", 400)
  const { sessionId, messages } = r.data
  if (messages.length > MAX_MENSAJES) {
    return respuesta(`La conversación superó el máximo de ${MAX_MENSAJES} mensajes. Inicia una conversación nueva.`)
  }
  if (messages.at(-1)?.role !== "user") return respuesta("El último mensaje debe ser del usuario.", 400)
  if (!process.env.ANTHROPIC_API_KEY) return respuesta("El backend no tiene configurada la clave del proveedor LLM (ANTHROPIC_API_KEY).")
  try {
    const turno = await ejecutarTurno(new AnthropicAdapter(), messages, { directory: process.cwd(), sessionId })
    return Response.json(turno)
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : "Error inesperado."
    console.error("chat:", mensaje)
    return respuesta(`No pude completar el turno: ${mensaje}`)
  }
}
