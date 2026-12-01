export const dynamic = "force-dynamic"

export function GET(): Response {
  return Response.json({ ok: true, provider: "anthropic", model: process.env.LLM_MODEL ?? "claude-opus-5-5" })
}
