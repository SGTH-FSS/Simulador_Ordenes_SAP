import { appendFile, mkdir, readFile } from "node:fs/promises"
import path from "node:path"
import { cargarMaestros } from "../oc/maestros.ts"
import type { OrdenCompra } from "../oc/tipos.ts"
import { dirSalida, normalizarNit } from "../oc/util.ts"
import type { SapAdapter } from "./adapter.ts"

type Registro = { numero_oc: string; fecha: string; orden: OrdenCompra }

const PRIMER_NUMERO = 4500000001

/** SAP simulado sobre out/sap/ordenes.jsonl. */
export class SapMock implements SapAdapter {
  private readonly directory: string

  constructor(directory: string) {
    this.directory = directory
  }

  private archivo(): string {
    return path.join(dirSalida(this.directory), "sap", "ordenes.jsonl")
  }

  private async registros(): Promise<Registro[]> {
    try {
      const texto = await readFile(this.archivo(), "utf8")
      return texto.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Registro)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return []
      throw e
    }
  }

  async consultarProveedor(nit: string) {
    const { proveedores } = await cargarMaestros(this.directory)
    const p = proveedores.find((x) => normalizarNit(x.nit) === normalizarNit(nit))
    return p ? { codigo_sap: p.codigo_sap, activo: p.activo } : null
  }

  async buscarOrdenPorReferencia(solicitud_id: string) {
    const r = (await this.registros()).find((x) => x.orden.referencia.solicitud_id === solicitud_id)
    return r ? { numero_oc: r.numero_oc, fecha: r.fecha } : null
  }

  async crearOrden(orden: OrdenCompra) {
    const existentes = await this.registros()
    const registro: Registro = {
      numero_oc: String(PRIMER_NUMERO + existentes.length),
      fecha: new Date().toISOString(),
      orden,
    }
    await mkdir(path.dirname(this.archivo()), { recursive: true })
    await appendFile(this.archivo(), JSON.stringify(registro) + "\n", "utf8")
    return { numero_oc: registro.numero_oc, fecha: registro.fecha }
  }
}
