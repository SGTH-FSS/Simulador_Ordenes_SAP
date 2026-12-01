// Ejecuta las herramientas sin modelo sobre los 6 casos de fixtures/ (sección 6.6).
import { rm } from "node:fs/promises"
import { dirSalida } from "./src/oc/util.ts"
import * as oc from "./src/tools/oc.ts"

type Salida = { ok: boolean; data?: Record<string, unknown>; error?: string }

const ctx = { directory: process.cwd(), sessionId: "demo" }
const parse = (s: string) => JSON.parse(s) as Salida

async function procesar(caso: string, confirmado?: boolean): Promise<void> {
  const v = parse(await oc.validar.execute({ caso }, ctx))
  if (!v.ok || !v.data) {
    console.log(`${caso}: error ${v.error}`)
    return
  }
  const d = v.data as { apta: boolean; bloqueos: { regla: string }[]; confirmaciones: { regla: string }[]; derivados: object; retroactiva: boolean }
  const c = parse(await oc.crear.execute({ caso, confirmado }, ctx))
  const resultado = c.ok ? `OC ${c.data?.numero_oc}${c.data?.idempotente ? " (idempotente)" : ""}` : `sin OC: ${c.error}`
  console.log(
    [
      `${caso}${confirmado ? " [confirmado=true]" : ""}`,
      `  apta=${d.apta} retroactiva=${d.retroactiva}`,
      `  bloqueos=[${d.bloqueos.map((b) => b.regla).join(", ")}] confirmaciones=[${d.confirmaciones.map((x) => x.regla).join(", ")}] derivados=${JSON.stringify(d.derivados)}`,
      `  resultado: ${resultado}`,
    ].join("\n"),
  )
}

async function main(): Promise<void> {
  await rm(dirSalida(ctx.directory), { recursive: true, force: true })
  await procesar("sol-001")
  await procesar("sol-001")
  await procesar("sol-002")
  await procesar("sol-002", true)
  await procesar("sol-003")
  await procesar("sol-004")
  await procesar("sol-004", true)
  await procesar("sol-005", true)
  await procesar("sol-006", true)
  console.log(`\nLog de control: out/control.csv`)
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
