"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"

type LlamadaVisible = { nombre: string; args: unknown; ok: boolean; resultado: string }
type Mensaje = {
  role: "user" | "assistant"
  content: string
  toolCalls?: LlamadaVisible[]
  needsConfirmation?: boolean
  error?: boolean
}

const nuevaSesion = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()))

function Llamada({ l }: { l: LlamadaVisible }) {
  return (
    <details style={{ margin: "4px 0", fontSize: 13, background: "#eef1f5", borderRadius: 6, padding: "4px 8px" }}>
      <summary style={{ cursor: "pointer" }}>
        <span aria-hidden>{l.ok ? "✅" : "⚠️"}</span> <code>{l.nombre}</code> <code style={{ color: "#555" }}>{JSON.stringify(l.args)}</code>
      </summary>
      <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", margin: "6px 0 0" }}>{l.resultado}</pre>
    </details>
  )
}

function Burbuja({ m }: { m: Mensaje }) {
  const esUsuario = m.role === "user"
  const borde = m.needsConfirmation ? "2px solid #d98e04" : m.error ? "2px solid #c0392b" : "1px solid #dde1e6"
  return (
    <div style={{ display: "flex", justifyContent: esUsuario ? "flex-end" : "flex-start", margin: "10px 0" }}>
      <div style={{ maxWidth: "85%", background: esUsuario ? "#1f6feb" : "#fff", color: esUsuario ? "#fff" : "inherit", border: esUsuario ? "none" : borde, borderRadius: 10, padding: "10px 12px" }}>
        {m.toolCalls && m.toolCalls.length > 0 && (
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 12, color: "#555" }}>Llamadas a herramientas ({m.toolCalls.length})</div>
            {m.toolCalls.map((l, i) => (
              <Llamada key={i} l={l} />
            ))}
          </div>
        )}
        <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.45 }}>{m.content}</div>
        {m.needsConfirmation && (
          <div role="status" style={{ marginTop: 10, background: "#fff4d6", border: "1px solid #d98e04", borderRadius: 6, padding: "6px 8px", fontWeight: 600 }}>
            ⏸ Esperando tu confirmación. Responde "confirmo" para crear la OC.
          </div>
        )}
      </div>
    </div>
  )
}

export default function Pagina() {
  const [mensajes, setMensajes] = useState<Mensaje[]>([])
  const [texto, setTexto] = useState("")
  const [pensando, setPensando] = useState(false)
  const [sesion, setSesion] = useState("")
  const fin = useRef<HTMLDivElement>(null)

  // Los efectos no devuelven nada: scrollIntoView puede devolver una promesa y React la tomaría como limpieza.
  useEffect(() => {
    setSesion(nuevaSesion())
  }, [])
  useEffect(() => {
    fin.current?.scrollIntoView({ behavior: "smooth" })
  }, [mensajes, pensando])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const contenido = texto.trim()
    if (!contenido || pensando) return
    const historial: Mensaje[] = [...mensajes, { role: "user", content: contenido }]
    setMensajes(historial)
    setTexto("")
    setPensando(true)
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sesion,
          messages: historial.map(({ role, content, needsConfirmation }) => ({ role, content, needsConfirmation })),
        }),
      })
      const d = (await r.json()) as { reply: string; toolCalls: LlamadaVisible[]; needsConfirmation: boolean; error?: boolean }
      setMensajes([...historial, { role: "assistant", content: d.reply, toolCalls: d.toolCalls, needsConfirmation: d.needsConfirmation, error: d.error }])
    } catch {
      setMensajes([...historial, { role: "assistant", content: "No pude comunicarme con el servidor. Revisa tu conexión e intenta de nuevo.", error: true }])
    } finally {
      setPensando(false)
    }
  }

  const esperando = mensajes.at(-1)?.needsConfirmation === true

  return (
    <main style={{ maxWidth: 860, margin: "0 auto", padding: 16, minHeight: "100vh", display: "flex", flexDirection: "column", boxSizing: "border-box" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div>
          <h1 style={{ fontSize: 20, margin: "4px 0" }}>Órdenes de Compra SAP</h1>
          <p style={{ margin: 0, fontSize: 13, color: "#555" }}>Prueba: "Procesa la solicitud sol-001 y crea la orden de compra."</p>
        </div>
        <button type="button" onClick={() => { setMensajes([]); setSesion(nuevaSesion()) }} style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #ccd", background: "#fff", cursor: "pointer" }}>
          Conversación nueva
        </button>
      </header>
      <section aria-live="polite" style={{ flex: 1, overflowY: "auto", padding: "8px 0" }}>
        {mensajes.map((m, i) => (
          <Burbuja key={i} m={m} />
        ))}
        {pensando && <p style={{ color: "#555", fontStyle: "italic" }}>Pensando…</p>}
        <div ref={fin} />
      </section>
      {esperando && (
        <div style={{ background: "#fff4d6", border: "1px solid #d98e04", borderRadius: 6, padding: "6px 10px", marginBottom: 8, fontSize: 14 }}>
          El agente espera tu confirmación antes de crear la OC.
        </div>
      )}
      <form onSubmit={enviar} style={{ display: "flex", gap: 8 }}>
        <input
          aria-label="Mensaje"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={esperando ? 'Escribe "confirmo" o pide un cambio' : "Escribe tu mensaje"}
          style={{ flex: 1, padding: "10px 12px", borderRadius: 8, border: "1px solid #ccd", fontSize: 15, minWidth: 0 }}
        />
        <button type="submit" disabled={pensando} style={{ padding: "10px 16px", borderRadius: 8, border: "none", background: "#1f6feb", color: "#fff", fontSize: 15, cursor: "pointer" }}>
          Enviar
        </button>
      </form>
    </main>
  )
}
