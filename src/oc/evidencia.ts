import { createHash } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { leerAprobacionCompleta } from "./paquete.ts"
import { dirSalida } from "./util.ts"

export type Evidencia = { contenido: string; sha256: string }

/** Contenido determinista de la evidencia: encabezados y cuerpo del correo (HU-4). */
export async function construirEvidencia(directory: string, caso: string): Promise<Evidencia> {
  const a = await leerAprobacionCompleta(directory, caso)
  if (!a) throw new Error("No hay correo de aprobación para generar la evidencia.")
  const contenido = [`De: ${a.de}`, `Para: ${a.para}`, `Fecha: ${a.fecha}`, `Asunto: ${a.asunto}`, "", a.cuerpo, ""].join("\n")
  return { contenido, sha256: createHash("sha256").update(contenido, "utf8").digest("hex") }
}

export async function escribirEvidencia(directory: string, caso: string): Promise<{ ruta: string; sha256: string }> {
  const ev = await construirEvidencia(directory, caso)
  const dir = path.join(dirSalida(directory), caso)
  await mkdir(dir, { recursive: true })
  const archivo = path.join(dir, "aprobacion.txt")
  await writeFile(archivo, `${ev.contenido}---\nsha256: ${ev.sha256}\n`, "utf8")
  return { ruta: `out/${caso}/aprobacion.txt`, sha256: ev.sha256 }
}
