import type { CentroCosto, Maestros, Proveedor } from "./maestros.ts"
import type { Derivados, Hallazgo, Paquete, Solicitud, Validacion } from "./tipos.ts"
import { dia, normalizarEmail, normalizarNit, normalizarNombre } from "./util.ts"

const TOLERANCIA_COTIZACION = 0.02

const cop = (n: number) => n.toLocaleString("es-CO")

/** RC1: por NIT; si no hay NIT, por nombre normalizado. */
export function buscarProveedor(s: Solicitud, maestros: Maestros): Proveedor | undefined {
  if (s.proveedor_nit) {
    const nit = normalizarNit(s.proveedor_nit)
    return maestros.proveedores.find((p) => normalizarNit(p.nit) === nit)
  }
  const nombre = normalizarNombre(s.proveedor_nombre)
  return maestros.proveedores.find((p) => normalizarNombre(p.nombre) === nombre)
}

function rc1(s: Solicitud, proveedor: Proveedor | undefined): Hallazgo | null {
  const clave = s.proveedor_nit ? `NIT ${s.proveedor_nit}` : `nombre "${s.proveedor_nombre}"`
  if (!proveedor) {
    return {
      regla: "RC1",
      mensaje: `El proveedor ${s.proveedor_nombre} (${clave}) no existe en el maestro de proveedores.`,
      accion_sugerida: "Solicitar la creación del proveedor en SAP (maestro de acreedores) o corregir el NIT antes de crear la OC.",
    }
  }
  if (!proveedor.activo) {
    return {
      regla: "RC1",
      mensaje: `El proveedor ${proveedor.nombre} (${proveedor.codigo_sap}) está inactivo.`,
      accion_sugerida: "Pedir a compras que reactive el proveedor o elegir otro proveedor activo.",
    }
  }
  return null
}

/** RC2 y RC3: aprobación válida y monto dentro del tope del aprobador. */
function rc2rc3(p: Paquete, s: Solicitud, centro: CentroCosto | undefined): Hallazgo | null {
  const a = p.aprobacion
  if (!a) {
    return { regla: "RC2", mensaje: "No hay correo de aprobación.", accion_sugerida: "Pedir al solicitante el correo de aprobación del líder." }
  }
  if (!a.aprobado) {
    return {
      regla: "RC2",
      mensaje: `El correo de aprobación de ${a.de} no contiene la palabra "Aprobado".`,
      accion_sugerida: "Pedir al líder una aprobación explícita.",
    }
  }
  const aprobador = centro?.aprobadores.find((x) => normalizarEmail(x.email) === normalizarEmail(a.de))
  if (!aprobador) {
    return {
      regla: "RC2",
      mensaje: `${a.de} no es aprobador del centro de costo ${s.centro_costo}.`,
      accion_sugerida: `Solicitar la aprobación a un aprobador de ${s.centro_costo}${centro ? ` (${centro.aprobadores.map((x) => x.email).join(", ")})` : ""} o corregir el centro de costo.`,
    }
  }
  if (s.valor_total > aprobador.tope) {
    return {
      regla: "RC3",
      mensaje: `El valor ${cop(s.valor_total)} supera el tope de ${aprobador.email} (${cop(aprobador.tope)}) en ${s.centro_costo}.`,
      accion_sugerida: "Escalar la aprobación a un aprobador con tope suficiente.",
    }
  }
  return null
}

function rc4(s: Solicitud, centro: CentroCosto | undefined): Hallazgo | null {
  if (!centro) {
    return { regla: "RC4", mensaje: `El centro de costo ${s.centro_costo} no existe.`, accion_sugerida: "Corregir el centro de costo en la solicitud." }
  }
  if (!centro.subareas.includes(s.subarea)) {
    return {
      regla: "RC4",
      mensaje: `La subárea "${s.subarea}" no pertenece a ${s.centro_costo} (${centro.subareas.join(", ")}).`,
      accion_sugerida: "Corregir la subárea en la solicitud.",
    }
  }
  return null
}

function rc10(s: Solicitud): Hallazgo | null {
  if (Math.abs(s.cantidad * s.valor_unitario - s.valor_total) <= 1) return null
  return {
    regla: "RC10",
    mensaje: `Cantidad × valor unitario (${cop(s.cantidad * s.valor_unitario)}) no coincide con el valor total (${cop(s.valor_total)}).`,
    accion_sugerida: "Pedir al solicitante que corrija la solicitud.",
  }
}

function rc5(p: Paquete, s: Solicitud): Hallazgo | null {
  if (!p.cotizacion) {
    return { regla: "RC5", mensaje: "No hay cotización del proveedor.", accion_sugerida: "Confirmar que se crea la OC sin cotización o pedirla al solicitante." }
  }
  const dif = Math.abs(p.cotizacion.total - s.valor_total) / s.valor_total
  if (dif <= TOLERANCIA_COTIZACION) return null
  return {
    regla: "RC5",
    mensaje: `La cotización (${cop(p.cotizacion.total)}) difiere de la solicitud (${cop(s.valor_total)}) en ${(dif * 100).toFixed(1)} %, por encima del 2 %.`,
    accion_sugerida: "Confirmar que se crea la OC por el valor de la solicitud o pedir una solicitud corregida.",
  }
}

function rc8(p: Paquete, s: Solicitud): Hallazgo | null {
  if (!p.factura || dia(p.factura.fecha) >= dia(s.fecha_solicitud)) return null
  return {
    regla: "RC8",
    mensaje: `La factura ${p.factura.numero} (${dia(p.factura.fecha)}) es anterior a la solicitud (${dia(s.fecha_solicitud)}): OC retroactiva.`,
    accion_sugerida: "Confirmar la creación; quedará marcada como retroactiva en el log de control.",
  }
}

function rc9(p: Paquete, s: Solicitud): Hallazgo | null {
  if (!p.aprobacion || dia(p.aprobacion.fecha) >= dia(s.fecha_solicitud)) return null
  return {
    regla: "RC9",
    mensaje: `La aprobación (${dia(p.aprobacion.fecha)}) es anterior a la solicitud (${dia(s.fecha_solicitud)}).`,
    accion_sugerida: "Confirmar que la aprobación corresponde a esta solicitud.",
  }
}

/** RC6 y RC7: derivados desde el maestro de proveedores. */
function derivar(s: Solicitud, proveedor: Proveedor | undefined): { derivados: Derivados; rc6: Hallazgo | null } {
  const derivados: Derivados = {}
  if (!proveedor) return { derivados, rc6: null }
  let rc6: Hallazgo | null = null
  if (!s.indicador_iva) {
    derivados.indicador_iva = proveedor.indicador_iva_default
    rc6 = {
      regla: "RC6",
      mensaje: `La solicitud no informa indicador de IVA; se toma ${proveedor.indicador_iva_default} del proveedor ${proveedor.nombre}.`,
      accion_sugerida: `Confirmar el indicador de IVA ${proveedor.indicador_iva_default}.`,
    }
  }
  if (!s.condiciones_pago) derivados.condiciones_pago = proveedor.condiciones_pago_default
  return { derivados, rc6 }
}

export function validarPaquete(p: Paquete, maestros: Maestros): Validacion {
  const s = p.solicitud
  if (!s) throw new Error("Falta la solicitud (solicitud.json); no se puede validar.")
  const proveedor = buscarProveedor(s, maestros)
  const centro = maestros.centros.find((c) => c.centro_costo === s.centro_costo)
  const proveedorOk = proveedor?.activo === true
  const { derivados, rc6 } = derivar(s, proveedorOk ? proveedor : undefined)
  const bloqueos = [rc1(s, proveedor), rc2rc3(p, s, centro), rc4(s, centro), rc10(s)].filter((h) => h !== null)
  const confirmaciones = [rc5(p, s), rc6, rc8(p, s), rc9(p, s)].filter((h) => h !== null)
  return {
    apta: bloqueos.length === 0,
    bloqueos,
    confirmaciones,
    derivados,
    retroactiva: rc8(p, s) !== null,
  }
}
