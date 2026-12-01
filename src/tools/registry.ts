import { z } from "zod"
import type { DefinicionHerramienta } from "../llm/adapter.ts"
import { registrarLlamada } from "../oc/control.ts"
import * as oc from "./oc.ts"

type Herramienta = {
  description: string
  args: Record<string, z.ZodType>
  execute(args: Record<string, unknown>, ctx: oc.Contexto): Promise<string>
}

/** El nombre que ve el modelo es <archivo>_<export> (6.2). */
const HERRAMIENTAS: Record<string, Herramienta> = {
  oc_leer_paquete: oc.leer_paquete,
  oc_validar: oc.validar,
  oc_construir_payload: oc.construir_payload,
  oc_generar_evidencia: oc.generar_evidencia,
  oc_crear: oc.crear,
}

export function definiciones(): DefinicionHerramienta[] {
  return Object.entries(HERRAMIENTAS).map(([nombre, h]) => {
    const { $schema: _omitido, ...esquema } = z.toJSONSchema(z.object(h.args)) as Record<string, unknown>
    return { nombre, descripcion: h.description, esquema }
  })
}

/** Valida los argumentos con zod antes de ejecutar; nunca lanza. */
export async function ejecutar(nombre: string, entrada: unknown, ctx: oc.Contexto): Promise<string> {
  const h = HERRAMIENTAS[nombre]
  let salida: string
  if (!h) {
    salida = JSON.stringify({ ok: false, error: `Herramienta desconocida: ${nombre}` })
  } else {
    const r = z.object(h.args).safeParse(entrada)
    salida = r.success
      ? await h.execute(r.data, ctx)
      : JSON.stringify({ ok: false, error: `Argumentos inválidos: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` })
  }
  const { ok } = JSON.parse(salida) as { ok: boolean }
  await registrarLlamada(ctx.directory, { sessionId: ctx.sessionId, herramienta: nombre, args: entrada, ok, salida: salida.slice(0, 500) })
  return salida
}
