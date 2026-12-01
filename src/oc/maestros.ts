import { readFile } from "node:fs/promises"
import path from "node:path"
import { dirFixtures } from "./util.ts"

export type Proveedor = {
  codigo_sap: string
  nit: string
  nombre: string
  condiciones_pago_default: string
  indicador_iva_default: string
  activo: boolean
}
export type Aprobador = { email: string; nombre: string; tope: number }
export type CentroCosto = { centro_costo: string; nombre: string; subareas: string[]; aprobadores: Aprobador[] }

export type Maestros = { proveedores: Proveedor[]; centros: CentroCosto[] }

async function leerJson<T>(archivo: string): Promise<T> {
  return JSON.parse(await readFile(archivo, "utf8")) as T
}

export async function cargarMaestros(directory: string): Promise<Maestros> {
  const base = path.join(dirFixtures(directory), "maestros")
  const [proveedores, centros] = await Promise.all([
    leerJson<Proveedor[]>(path.join(base, "proveedores.json")),
    leerJson<CentroCosto[]>(path.join(base, "centros-costo.json")),
  ])
  return { proveedores, centros }
}
