export const dynamic = "force-dynamic"

/** Solo muestra nombres de modelo con forma válida: nunca un valor que parezca una clave (sección 8). */
function modeloSeguro(): string {
  const m = process.env.LLM_MODEL ?? "claude-opus-5-5"
  return /^[a-z0-9][a-z0-9.\-]{1,63}$/.test(m) && !m.startsWith("sk-") ? m : "configuración inválida"
}

export function GET(): Response {
  return Response.json({ ok: true, provider: "anthropic", model: modeloSeguro() })
}
