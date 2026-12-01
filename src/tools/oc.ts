import { z } from "zod"
import { registrarControl } from "../oc/control.ts"
import { escribirEvidencia } from "../oc/evidencia.ts"
import { cargarMaestros } from "../oc/maestros.ts"
import { leerPaquete } from "../oc/paquete.ts"
import { construirOrden, guardarTrazabilidad } from "../oc/payload.ts"
import { validarPaquete } from "../oc/reglas.ts"
import { fallo, mensajeError, ok } from "../oc/util.ts"
import { SapMock } from "../sap/mock.ts"

export type Contexto = { directory: string; sessionId: string }

const caso = z.string().describe('Nombre de la carpeta del caso en fixtures/solicitudes/, por ejemplo "sol-001"')

/** Las herramientas releen el caso desde fixtures: no confían en datos que pase el modelo. */
async function evaluar(directory: string, nombreCaso: string) {
  const [paquete, maestros] = await Promise.all([leerPaquete(directory, nombreCaso), cargarMaestros(directory)])
  return { paquete, maestros, validacion: validarPaquete(paquete, maestros) }
}

export const leer_paquete = {
  description: "Lee y normaliza el paquete de un caso (correo, solicitud, cotización, aprobación y factura si existe).",
  args: { caso },
  async execute(args: { caso: string }, ctx: Contexto): Promise<string> {
    try {
      const p = await leerPaquete(ctx.directory, args.caso)
      const cotizacion = p.cotizacion && { ...p.cotizacion, texto: p.cotizacion.texto.slice(0, 600) }
      return ok({ ...p, cotizacion })
    } catch (e) {
      return fallo(mensajeError(e))
    }
  },
}

export const validar = {
  description: "Valida el caso contra maestros y controles RC1-RC10 y devuelve apta, bloqueos, confirmaciones, derivados y retroactiva.",
  args: {
    caso,
    paquete: z.unknown().optional().describe("Opcional. La herramienta relee el paquete desde fixtures; no hace falta enviarlo."),
  },
  async execute(args: { caso: string; paquete?: unknown }, ctx: Contexto): Promise<string> {
    try {
      return ok((await evaluar(ctx.directory, args.caso)).validacion)
    } catch (e) {
      return fallo(mensajeError(e))
    }
  },
}

export const construir_payload = {
  description: "Construye la orden de compra tal como quedaría en SAP y guarda su trazabilidad; solo para casos aptos.",
  args: {
    caso,
    paquete: z.unknown().optional().describe("Opcional. Se relee desde fixtures."),
    derivados: z.unknown().optional().describe("Opcional. Se recalculan desde los maestros."),
  },
  async execute(args: { caso: string; paquete?: unknown; derivados?: unknown }, ctx: Contexto): Promise<string> {
    try {
      const { paquete, maestros, validacion } = await evaluar(ctx.directory, args.caso)
      const { orden, trazabilidad } = await construirOrden(ctx.directory, args.caso, paquete, validacion, maestros, false)
      const ruta_trazabilidad = await guardarTrazabilidad(ctx.directory, args.caso, trazabilidad)
      return ok({ orden, ruta_trazabilidad })
    } catch (e) {
      return fallo(mensajeError(e))
    }
  },
}

export const generar_evidencia = {
  description: "Genera el archivo de evidencia del correo de aprobación con su hash sha256.",
  args: { caso },
  async execute(args: { caso: string }, ctx: Contexto): Promise<string> {
    try {
      return ok(await escribirEvidencia(ctx.directory, args.caso))
    } catch (e) {
      return fallo(mensajeError(e))
    }
  },
}

export const crear = {
  description: "Crea la OC en el SAP simulado; revalida el caso y exige confirmado=true si hay confirmaciones pendientes.",
  args: {
    caso,
    payload: z.unknown().optional().describe("Opcional. La herramienta reconstruye el payload validado; lo enviado se ignora."),
    confirmado: z.boolean().optional().describe("true solo si el usuario confirmó explícitamente en su último mensaje."),
  },
  async execute(args: { caso: string; payload?: unknown; confirmado?: boolean }, ctx: Contexto): Promise<string> {
    try {
      const { paquete, maestros, validacion: v } = await evaluar(ctx.directory, args.caso)
      const solicitud_id = paquete.solicitud?.solicitud_id ?? args.caso
      const fila = {
        solicitud_id,
        retroactiva: v.retroactiva,
        bloqueos: v.bloqueos.map((b) => b.regla),
        confirmaciones: v.confirmaciones.map((c) => c.regla),
      }
      if (!v.apta) {
        await registrarControl(ctx.directory, { ...fila, resultado: "bloqueada", numero_oc: "" })
        return fallo(`Bloqueado, no se crea la OC: ${v.bloqueos.map((b) => `${b.regla} ${b.mensaje} Acción: ${b.accion_sugerida}`).join(" ")}`)
      }
      const sap = new SapMock(ctx.directory)
      const existente = await sap.buscarOrdenPorReferencia(solicitud_id)
      if (existente) {
        await registrarControl(ctx.directory, { ...fila, resultado: "idempotente", numero_oc: existente.numero_oc })
        const evidencia = await escribirEvidencia(ctx.directory, args.caso)
        return ok({ numero_oc: existente.numero_oc, fecha: existente.fecha, idempotente: true, ruta_evidencia: evidencia.ruta })
      }
      if (v.confirmaciones.length > 0 && args.confirmado !== true) {
        await registrarControl(ctx.directory, { ...fila, resultado: "pendiente_confirmacion", numero_oc: "" })
        return fallo(`Requiere confirmación: ${v.confirmaciones.map((c) => `${c.regla} ${c.mensaje}`).join(" ")}`)
      }
      const { orden, trazabilidad } = await construirOrden(ctx.directory, args.caso, paquete, v, maestros, args.confirmado === true)
      await guardarTrazabilidad(ctx.directory, args.caso, trazabilidad)
      const evidencia = await escribirEvidencia(ctx.directory, args.caso)
      const creada = await sap.crearOrden(orden)
      await registrarControl(ctx.directory, { ...fila, resultado: "creada", numero_oc: creada.numero_oc })
      return ok({ ...creada, idempotente: false, ruta_evidencia: evidencia.ruta })
    } catch (e) {
      return fallo(mensajeError(e))
    }
  },
}
