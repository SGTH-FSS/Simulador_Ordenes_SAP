// Ciclo del agente con un modelo simulado: confirmación humana (CA3) y herramientas visibles (CA4). Sin red.
import assert from "node:assert/strict"
import { mkdtemp } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { before, describe, it } from "node:test"
import { ejecutarTurno, hayConfirmacionHumana, type MensajeChat } from "../src/agent/loop.ts"
import type { Bloque, LlmAdapter, Respuesta } from "../src/llm/adapter.ts"

/** Modelo guionado: devuelve en orden las llamadas indicadas y luego un texto final. */
function modeloGuionado(llamadas: Array<{ nombre: string; entrada: unknown }>, final: string): LlmAdapter {
  let paso = 0
  return {
    proveedor: "falso",
    modelo: "guion",
    async enviar(): Promise<Respuesta> {
      const l = llamadas[paso++]
      const bloques: Bloque[] = l ? [{ tipo: "herramienta", id: `t${paso}`, nombre: l.nombre, entrada: l.entrada }] : [{ tipo: "texto", texto: final }]
      return { bloques, fin: l ? "herramientas" : "fin", crudo: undefined }
    },
  }
}

const ctx = { directory: process.cwd(), sessionId: "test-agente" }

before(async () => {
  process.env.OUT_DIR = await mkdtemp(path.join(os.tmpdir(), "oc-agente-"))
})

describe("ciclo del agente", () => {
  it("sol-004: pide confirmación y no deja crear sin un sí explícito", async () => {
    const historial: MensajeChat[] = [{ role: "user", content: "Procesa la solicitud sol-004 y no la crees hasta que confirme" }]
    const t1 = await ejecutarTurno(
      modeloGuionado([{ nombre: "oc_validar", entrada: { caso: "sol-004" } }, { nombre: "oc_crear", entrada: { caso: "sol-004", confirmado: true } }], "¿Confirmas?"),
      historial,
      ctx,
    )
    assert.equal(t1.needsConfirmation, true)
    assert.deepEqual(t1.toolCalls.map((c) => c.nombre), ["oc_validar", "oc_crear"])
    assert.equal(t1.toolCalls[1].ok, false, "confirmado=true sin confirmación humana debe ignorarse")

    const historial2: MensajeChat[] = [...historial, { role: "assistant", content: t1.reply, needsConfirmation: true }, { role: "user", content: "confirmo" }]
    const t2 = await ejecutarTurno(modeloGuionado([{ nombre: "oc_crear", entrada: { caso: "sol-004", confirmado: true } }], "OC creada"), historial2, ctx)
    assert.equal(t2.toolCalls[0].ok, true)
    assert.equal(t2.needsConfirmation, false)
  })

  it("solo cuenta como confirmación un sí tras una pregunta de confirmación", () => {
    const pregunta: MensajeChat = { role: "assistant", content: "¿Confirmas?", needsConfirmation: true }
    assert.equal(hayConfirmacionHumana([pregunta, { role: "user", content: "Sí, confirmo" }]), true)
    assert.equal(hayConfirmacionHumana([pregunta, { role: "user", content: "no, espera" }]), false)
    assert.equal(hayConfirmacionHumana([{ role: "assistant", content: "Hola" }, { role: "user", content: "confirmo" }]), false)
  })
})
