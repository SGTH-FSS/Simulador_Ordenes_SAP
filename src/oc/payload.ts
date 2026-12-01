import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { construirEvidencia } from "./evidencia.ts"
import type { Maestros } from "./maestros.ts"
import { itemCotizacion } from "./paquete.ts"
import { buscarProveedor } from "./reglas.ts"
import { OrdenCompraSchema, type OrdenCompra, type Paquete, type Validacion } from "./tipos.ts"
import { dia, dirSalida } from "./util.ts"

/** Fuentes de 7.4/HU-3. "derivado" cubre constantes, correo, aprobación y evidencia calculada. */
type Fuente = "solicitud" | "cotizacion" | "maestro.proveedores" | "derivado"

/** H si es hora de servicio, MES si es mensualidad, UN en otro caso (7.4). */
export function unidadDesdeCotizacion(texto: string | undefined): "UN" | "H" | "MES" {
  const item = texto ? (itemCotizacion(texto) ?? "") : ""
  if (/\bhoras?\b/i.test(item)) return "H"
  if (/\b(mes|mensual|mensualidad)\b/i.test(item)) return "MES"
  return "UN"
}

export async function construirOrden(
  directory: string,
  caso: string,
  p: Paquete,
  v: Validacion,
  maestros: Maestros,
  confirmado: boolean,
): Promise<{ orden: OrdenCompra; trazabilidad: Record<string, Fuente> }> {
  const s = p.solicitud
  if (!s) throw new Error("Falta la solicitud.")
  if (!v.apta) throw new Error(`El caso no es apto: ${v.bloqueos.map((b) => b.regla).join(", ")}.`)
  const proveedor = buscarProveedor(s, maestros)
  if (!proveedor || !p.aprobacion) throw new Error("Falta proveedor o aprobación.")
  const evidencia = await construirEvidencia(directory, caso)

  const orden = OrdenCompraSchema.parse({
    referencia: { solicitud_id: s.solicitud_id, correo_id: p.correo?.id ?? "", cotizacion_ref: p.cotizacion?.ref ?? null },
    sociedad: "1000",
    organizacion_compras: "1000",
    proveedor: { codigo_sap: proveedor.codigo_sap, nit: proveedor.nit, nombre: proveedor.nombre },
    moneda: s.moneda,
    condiciones_pago: s.condiciones_pago ?? v.derivados.condiciones_pago,
    aprobador: { email: p.aprobacion.de, fecha_aprobacion: dia(p.aprobacion.fecha), evidencia_sha256: evidencia.sha256 },
    posiciones: [
      {
        numero: 10,
        descripcion: s.descripcion.slice(0, 40),
        cantidad: s.cantidad,
        unidad: unidadDesdeCotizacion(p.cotizacion?.texto),
        precio_unitario: s.valor_unitario,
        centro_costo: s.centro_costo,
        subarea: s.subarea,
        indicador_iva: s.indicador_iva ?? v.derivados.indicador_iva,
      },
    ],
    excepciones: v.confirmaciones.map((c) => ({
      codigo: c.regla,
      detalle: c.mensaje,
      confirmado_por: confirmado ? "analista" : null,
    })),
  })

  const trazabilidad: Record<string, Fuente> = {
    "referencia.solicitud_id": "solicitud",
    "referencia.correo_id": "derivado",
    "referencia.cotizacion_ref": "cotizacion",
    sociedad: "derivado",
    organizacion_compras: "derivado",
    "proveedor.codigo_sap": "maestro.proveedores",
    "proveedor.nit": "maestro.proveedores",
    "proveedor.nombre": "maestro.proveedores",
    moneda: "solicitud",
    condiciones_pago: s.condiciones_pago ? "solicitud" : "derivado",
    "aprobador.email": "derivado",
    "aprobador.fecha_aprobacion": "derivado",
    "aprobador.evidencia_sha256": "derivado",
    "posiciones[0].numero": "derivado",
    "posiciones[0].descripcion": "solicitud",
    "posiciones[0].cantidad": "solicitud",
    "posiciones[0].unidad": "cotizacion",
    "posiciones[0].precio_unitario": "solicitud",
    "posiciones[0].centro_costo": "solicitud",
    "posiciones[0].subarea": "solicitud",
    "posiciones[0].indicador_iva": s.indicador_iva ? "solicitud" : "derivado",
  }
  orden.excepciones.forEach((_, i) => {
    trazabilidad[`excepciones[${i}]`] = "derivado"
  })
  return { orden, trazabilidad }
}

export async function guardarTrazabilidad(directory: string, caso: string, trazabilidad: Record<string, string>): Promise<string> {
  const dir = path.join(dirSalida(directory), caso)
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, "trazabilidad.json"), JSON.stringify(trazabilidad, null, 2), "utf8")
  return `out/${caso}/trazabilidad.json`
}
