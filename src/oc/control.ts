import { appendFile, mkdir } from "node:fs/promises"
import { existsSync } from "node:fs"
import path from "node:path"
import { dirSalida } from "./util.ts"

export type FilaControl = {
  solicitud_id: string
  resultado: "creada" | "idempotente" | "bloqueada" | "pendiente_confirmacion"
  numero_oc: string
  retroactiva: boolean
  bloqueos: string[]
  confirmaciones: string[]
}

const csv = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** Una fila por intento de creación en out/control.csv (HU-5). */
export async function registrarControl(directory: string, f: FilaControl): Promise<void> {
  const dir = dirSalida(directory)
  await mkdir(dir, { recursive: true })
  const archivo = path.join(dir, "control.csv")
  const encabezado = existsSync(archivo) ? "" : "solicitud_id,resultado,numero_oc,retroactiva,bloqueos,confirmaciones,ts\n"
  const fila = [f.solicitud_id, f.resultado, f.numero_oc, String(f.retroactiva), f.bloqueos.join("|"), f.confirmaciones.join("|"), new Date().toISOString()]
  await appendFile(archivo, encabezado + fila.map(csv).join(",") + "\n", "utf8")
}

/** Registro de cada llamada a herramienta en out/log.jsonl (CA4). */
export async function registrarLlamada(directory: string, entrada: Record<string, unknown>): Promise<void> {
  try {
    const dir = dirSalida(directory)
    await mkdir(dir, { recursive: true })
    await appendFile(path.join(dir, "log.jsonl"), JSON.stringify({ ts: new Date().toISOString(), ...entrada }) + "\n", "utf8")
  } catch {
    // El log nunca debe romper el flujo del agente.
  }
}
