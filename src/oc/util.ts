import path from "node:path"

export function ok<T>(data: T): string {
  return JSON.stringify({ ok: true, data })
}

export function fallo(error: string): string {
  return JSON.stringify({ ok: false, error })
}

export function mensajeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function sinTildes(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "")
}

/** Minúsculas, sin tildes, sin puntuación y con espacios simples (7.3). */
export function normalizarNombre(s: string): string {
  return sinTildes(s)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

export function normalizarEmail(s: string): string {
  return sinTildes(s).toLowerCase().trim()
}

/** `900.555.111-2` → `900555111`. */
export function normalizarNit(s: string): string {
  return s.split("-")[0].replace(/\D/g, "")
}

/** Montos con punto como separador de miles y coma decimal opcional. */
export function parsearMonto(s: string): number {
  const limpio = s.replace(/[^\d.,]/g, "").replace(/\./g, "").replace(",", ".")
  const n = Number(limpio)
  if (limpio === "" || Number.isNaN(n)) throw new Error(`Monto no numérico: "${s}"`)
  return n
}

/** Fechas comparadas por día: primeros 10 caracteres. */
export function dia(s: string): string {
  return s.slice(0, 10)
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${dia(fecha)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

const CASO_VALIDO = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/

/** El caso debe ser un nombre de carpeta simple (sección 8, seguridad). */
export function validarCaso(caso: string): void {
  if (!CASO_VALIDO.test(caso)) throw new Error(`Nombre de caso inválido: "${caso}". Usa un nombre como "sol-001".`)
}

export function dirFixtures(directory: string): string {
  return path.join(directory, "fixtures")
}

export function dirSalida(directory: string): string {
  if (process.env.OUT_DIR) return process.env.OUT_DIR
  if (process.env.VERCEL) return "/tmp/out"
  return path.join(directory, "out")
}
