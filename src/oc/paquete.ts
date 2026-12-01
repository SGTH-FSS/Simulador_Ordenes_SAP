import { readFile } from "node:fs/promises"
import path from "node:path"
import type { z } from "zod"
import { AprobacionSchema, CorreoSchema, SolicitudSchema, type Cotizacion, type Paquete } from "./tipos.ts"
import { dirFixtures, normalizarNit, parsearMonto, sumarDias, validarCaso } from "./util.ts"

async function leerOpcional(archivo: string): Promise<string | null> {
  try {
    return await readFile(archivo, "utf8")
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null
    throw e
  }
}

function parsearJson<S extends z.ZodType>(texto: string, schema: S, nombre: string): z.infer<S> {
  let crudo: unknown
  try {
    crudo = JSON.parse(texto)
  } catch {
    throw new Error(`${nombre} no es un JSON válido.`)
  }
  const r = schema.safeParse(crudo)
  if (!r.success) {
    const detalle = r.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`).join("; ")
    throw new Error(`${nombre} tiene campos inválidos: ${detalle}`)
  }
  return r.data
}

function buscar(texto: string, re: RegExp): string | null {
  const m = texto.match(re)
  return m ? m[1].trim() : null
}

export function parsearCotizacion(texto: string): Cotizacion {
  const primera = texto.split(/\r?\n/)[0] ?? ""
  const total = texto.match(/TOTAL \(IVA incluido\):\s*([A-Z]{3})\s*([\d.,]+)/i)
  if (!total) throw new Error("La cotización no tiene la línea 'TOTAL (IVA incluido)'.")
  const nit = buscar(texto, /^NIT:\s*([\d.\-]+)/m)
  const fecha = buscar(texto, /^Fecha:\s*(\d{4}-\d{2}-\d{2})/m)
  const validez = buscar(texto, /Validez de la oferta:\s*(\d+)\s*d[ií]as/i)
  return {
    ref: buscar(primera, /COTIZACI[ÓO]N\s+(\S+)/i),
    proveedor: buscar(texto, /^Proveedor:\s*(.+)$/m) ?? "",
    nit: nit ? normalizarNit(nit) : null,
    total: parsearMonto(total[2]),
    moneda: total[1].toUpperCase(),
    validez_hasta: fecha && validez ? sumarDias(fecha, Number(validez)) : null,
    texto,
  }
}

export function parsearFactura(texto: string): { numero: string; fecha: string; total: number } {
  const numero = buscar(texto, /No\.\s*(\S+)/)
  const fecha = buscar(texto, /Fecha de emisi[óo]n:\s*(\d{4}-\d{2}-\d{2})/i)
  const total = buscar(texto, /^TOTAL:\s*[A-Z]{3}\s*([\d.,]+)/m)
  if (!numero || !fecha || !total) throw new Error("La factura no tiene número, fecha de emisión o total.")
  return { numero, fecha, total: parsearMonto(total) }
}

/** Descripción del primer ítem de la cotización (línea "1. ... | ..."). */
export function itemCotizacion(texto: string): string | null {
  return buscar(texto, /^\s*\d+\.\s*([^|\r\n]+)/m)
}

const ARCHIVOS = ["correo.json", "solicitud.json", "cotizacion.txt", "aprobacion.json", "factura.txt"]

export async function leerPaquete(directory: string, caso: string): Promise<Paquete> {
  validarCaso(caso)
  const base = path.join(dirFixtures(directory), "solicitudes", caso)
  const [correoTxt, solicitudTxt, cotizacionTxt, aprobacionTxt, facturaTxt] = await Promise.all(
    ARCHIVOS.map((f) => leerOpcional(path.join(base, f))),
  )
  if ([correoTxt, solicitudTxt, cotizacionTxt, aprobacionTxt].every((t) => t === null)) {
    throw new Error(`No existe el caso "${caso}" en fixtures/solicitudes/.`)
  }
  const faltantes = (
    [
      ["correo", correoTxt],
      ["solicitud", solicitudTxt],
      ["cotizacion", cotizacionTxt],
      ["aprobacion", aprobacionTxt],
    ] as const
  )
    .filter(([, t]) => t === null)
    .map(([n]) => n)

  const correo = correoTxt === null ? null : parsearJson(correoTxt, CorreoSchema, "correo.json")
  const aprobacion = aprobacionTxt === null ? null : parsearJson(aprobacionTxt, AprobacionSchema, "aprobacion.json")
  return {
    correo: correo && { id: correo.id, de: correo.de, asunto: correo.asunto, fecha: correo.fecha },
    solicitud: solicitudTxt === null ? null : parsearJson(solicitudTxt, SolicitudSchema, "solicitud.json"),
    cotizacion: cotizacionTxt === null ? null : parsearCotizacion(cotizacionTxt),
    aprobacion: aprobacion && {
      de: aprobacion.de,
      fecha: aprobacion.fecha,
      aprobado: /aprobado/i.test(aprobacion.cuerpo),
      texto: aprobacion.cuerpo,
    },
    factura: facturaTxt === null ? null : parsearFactura(facturaTxt),
    faltantes,
  }
}

/** Aprobación completa (con encabezados) para la evidencia. */
export async function leerAprobacionCompleta(directory: string, caso: string) {
  validarCaso(caso)
  const texto = await leerOpcional(path.join(dirFixtures(directory), "solicitudes", caso, "aprobacion.json"))
  return texto === null ? null : parsearJson(texto, AprobacionSchema, "aprobacion.json")
}
