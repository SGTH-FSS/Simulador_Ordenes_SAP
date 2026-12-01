import Anthropic from "@anthropic-ai/sdk"
import type { Bloque, DefinicionHerramienta, LlmAdapter, Mensaje, Respuesta } from "./adapter.ts"

type Esfuerzo = "low" | "medium" | "high" | "xhigh" | "max"
const ESFUERZOS: readonly string[] = ["low", "medium", "high", "xhigh", "max"]

/** Modelos que aceptan la recuperación automática del servidor ante un rechazo. */
const CON_FALLBACK = /^claude-(fable-5|mythos-5|opus-5|sonnet-5-5)/

function aParam(b: Bloque): Anthropic.Beta.BetaContentBlockParam {
  if (b.tipo === "texto") return { type: "text", text: b.texto }
  if (b.tipo === "herramienta") return { type: "tool_use", id: b.id, name: b.nombre, input: b.entrada }
  return { type: "tool_result", tool_use_id: b.id, content: b.contenido, is_error: b.error }
}

function aMensajes(mensajes: Mensaje[]): Anthropic.Beta.BetaMessageParam[] {
  return mensajes.flatMap((m): Anthropic.Beta.BetaMessageParam[] => {
    if (m.rol === "sistema") return []
    if (m.rol === "usuario") return [{ role: "user", content: m.bloques.map(aParam) }]
    const content = (m.crudo as Anthropic.Beta.BetaContentBlockParam[] | undefined) ?? m.bloques.map(aParam)
    return [{ role: "assistant", content }]
  })
}

function deBloque(b: Anthropic.Beta.BetaContentBlock): Bloque | null {
  if (b.type === "text") return { tipo: "texto", texto: b.text }
  if (b.type === "tool_use") return { tipo: "herramienta", id: b.id, nombre: b.name, entrada: b.input }
  return null
}

function traducirError(e: unknown): Error {
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new Error("El proveedor LLM no respondió a tiempo. Intenta de nuevo.")
  if (e instanceof Anthropic.AuthenticationError) return new Error("La clave del proveedor LLM no es válida o no está configurada.")
  if (e instanceof Anthropic.NotFoundError) return new Error("El modelo configurado en LLM_MODEL no existe o no está disponible.")
  if (e instanceof Anthropic.RateLimitError) return new Error("El proveedor LLM está limitando las solicitudes. Espera un momento y reintenta.")
  if (e instanceof Anthropic.APIConnectionError) return new Error("No se pudo conectar con el proveedor LLM.")
  if (e instanceof Anthropic.APIError) return new Error(`El proveedor LLM devolvió un error (${e.status ?? "sin código"}).`)
  return e instanceof Error ? e : new Error(String(e))
}

export class AnthropicAdapter implements LlmAdapter {
  readonly proveedor = "anthropic"
  readonly modelo: string
  private readonly cliente: Anthropic
  private readonly maxTokens: number
  private readonly esfuerzo: Esfuerzo | undefined

  constructor() {
    this.modelo = process.env.LLM_MODEL ?? "claude-opus-5-5"
    this.maxTokens = Number(process.env.LLM_MAX_TOKENS ?? 4096)
    const e = process.env.LLM_EFFORT ?? "low"
    this.esfuerzo = ESFUERZOS.includes(e) && !this.modelo.startsWith("claude-haiku-4") ? (e as Esfuerzo) : undefined
    this.timeoutMs = Number(process.env.LLM_TIMEOUT_MS ?? 45000)
    this.cliente = new Anthropic({ timeout: this.timeoutMs, maxRetries: 0 })
  }

  private readonly timeoutMs: number

  async enviar(mensajes: Mensaje[], herramientas: DefinicionHerramienta[], opciones?: { timeoutMs?: number }): Promise<Respuesta> {
    const timeout = Math.max(1000, Math.min(this.timeoutMs, opciones?.timeoutMs ?? this.timeoutMs))
    const system = mensajes.flatMap((m) => (m.rol === "sistema" ? [m.texto] : [])).join("\n\n")
    const conFallback = CON_FALLBACK.test(this.modelo)
    try {
      const r = await this.cliente.beta.messages.create({
        model: this.modelo,
        max_tokens: this.maxTokens,
        system,
        messages: aMensajes(mensajes),
        tools: herramientas.map((h) => ({
          name: h.nombre,
          description: h.descripcion,
          input_schema: h.esquema as Anthropic.Beta.BetaTool.InputSchema,
        })),
        ...(this.esfuerzo ? { output_config: { effort: this.esfuerzo } } : {}),
        ...(conFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      }, { timeout })
      const fin =
        r.stop_reason === "tool_use"
          ? "herramientas"
          : r.stop_reason === "end_turn"
            ? "fin"
            : r.stop_reason === "max_tokens"
              ? "tope_tokens"
              : r.stop_reason === "refusal"
                ? "rechazo"
                : "otro"
      return { bloques: r.content.map(deBloque).filter((b) => b !== null), fin, crudo: r.content }
    } catch (e) {
      throw traducirError(e)
    }
  }
}
