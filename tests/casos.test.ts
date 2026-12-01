// Pruebas de aceptación de la sección 7.6: sin red y sin modelo.
import assert from "node:assert/strict"
import { mkdtemp, readFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { before, describe, it } from "node:test"
import * as oc from "../src/tools/oc.ts"

type Salida = { ok: boolean; data?: Record<string, unknown>; error?: string }
type V = { apta: boolean; bloqueos: { regla: string }[]; confirmaciones: { regla: string }[]; derivados: Record<string, string>; retroactiva: boolean }

const ctx = { directory: process.cwd(), sessionId: "test" }
const run = async (s: Promise<string>) => JSON.parse(await s) as Salida
const reglas = (xs: { regla: string }[]) => xs.map((x) => x.regla)

async function validar(caso: string): Promise<V> {
  const r = await run(oc.validar.execute({ caso }, ctx))
  assert.equal(r.ok, true, r.error)
  return r.data as unknown as V
}

before(async () => {
  process.env.OUT_DIR = await mkdtemp(path.join(os.tmpdir(), "oc-test-"))
})

describe("casos de referencia 7.6", () => {
  it("sol-001: flujo normal, OC 4500000001 e idempotencia", async () => {
    const v = await validar("sol-001")
    assert.deepEqual([v.apta, reglas(v.bloqueos), reglas(v.confirmaciones), v.derivados, v.retroactiva], [true, [], [], {}, false])
    const c1 = await run(oc.crear.execute({ caso: "sol-001" }, ctx))
    assert.equal(c1.ok, true, c1.error)
    assert.equal(c1.data?.numero_oc, "4500000001")
    assert.equal(c1.data?.idempotente, false)
    const c2 = await run(oc.crear.execute({ caso: "sol-001" }, ctx))
    assert.equal(c2.data?.numero_oc, "4500000001")
    assert.equal(c2.data?.idempotente, true)
  })

  it("sol-002: RC1 bloquea incluso con confirmado=true", async () => {
    const v = await validar("sol-002")
    assert.deepEqual([v.apta, reglas(v.bloqueos), reglas(v.confirmaciones), v.derivados, v.retroactiva], [false, ["RC1"], [], {}, false])
    const c = await run(oc.crear.execute({ caso: "sol-002", confirmado: true }, ctx))
    assert.equal(c.ok, false)
    assert.match(c.error ?? "", /RC1/)
  })

  it("sol-003: RC2 bloquea", async () => {
    const v = await validar("sol-003")
    assert.deepEqual([v.apta, reglas(v.bloqueos), reglas(v.confirmaciones), v.derivados, v.retroactiva], [false, ["RC2"], [], {}, false])
    const c = await run(oc.crear.execute({ caso: "sol-003", confirmado: true }, ctx))
    assert.equal(c.ok, false)
  })

  it("sol-004: RC5 exige confirmación y unidad H", async () => {
    const v = await validar("sol-004")
    assert.deepEqual([v.apta, reglas(v.bloqueos), reglas(v.confirmaciones), v.derivados, v.retroactiva], [true, [], ["RC5"], {}, false])
    const p = await run(oc.construir_payload.execute({ caso: "sol-004" }, ctx))
    const orden = p.data?.orden as { posiciones: { unidad: string }[] }
    assert.equal(orden.posiciones[0].unidad, "H")
    const sin = await run(oc.crear.execute({ caso: "sol-004" }, ctx))
    assert.equal(sin.ok, false)
    assert.match(sin.error ?? "", /requiere confirmación/i)
    const con = await run(oc.crear.execute({ caso: "sol-004", confirmado: true }, ctx))
    assert.equal(con.ok, true, con.error)
    assert.match(String(con.data?.numero_oc), /^45000000\d\d$/)
  })

  it("sol-005: RC8 retroactiva, se crea solo con confirmación y queda en control", async () => {
    const v = await validar("sol-005")
    assert.deepEqual([v.apta, reglas(v.bloqueos), reglas(v.confirmaciones), v.derivados, v.retroactiva], [true, [], ["RC8"], {}, true])
    assert.equal((await run(oc.crear.execute({ caso: "sol-005" }, ctx))).ok, false)
    const con = await run(oc.crear.execute({ caso: "sol-005", confirmado: true }, ctx))
    assert.equal(con.ok, true, con.error)
    const control = await readFile(path.join(process.env.OUT_DIR ?? "", "control.csv"), "utf8")
    assert.match(control, /SOL-2026-005,creada,\d+,true,,RC8,/)
  })

  it("sol-006: RC6 con derivados C1 y Z030, proveedor por nombre", async () => {
    const v = await validar("sol-006")
    assert.deepEqual([v.apta, reglas(v.bloqueos), reglas(v.confirmaciones), v.derivados, v.retroactiva], [
      true,
      [],
      ["RC6"],
      { indicador_iva: "C1", condiciones_pago: "Z030" },
      false,
    ])
    assert.equal((await run(oc.crear.execute({ caso: "sol-006" }, ctx))).ok, false)
    const con = await run(oc.crear.execute({ caso: "sol-006", confirmado: true }, ctx))
    assert.equal(con.ok, true, con.error)
  })

  it("errores tipados: caso inválido o inexistente", async () => {
    assert.equal((await run(oc.leer_paquete.execute({ caso: "../etc" }, ctx))).ok, false)
    assert.equal((await run(oc.leer_paquete.execute({ caso: "sol-999" }, ctx))).ok, false)
  })
})
