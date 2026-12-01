// Interfaz propia del proveedor LLM: cambiar de proveedor no toca el ciclo del agente.

export type Bloque =
  | { tipo: "texto"; texto: string }
  | { tipo: "herramienta"; id: string; nombre: string; entrada: unknown }
  | { tipo: "resultado"; id: string; contenido: string; error: boolean }

export type Mensaje =
  | { rol: "sistema"; texto: string }
  | { rol: "usuario"; bloques: Bloque[] }
  /** `crudo` conserva la respuesta original del proveedor para reenviarla sin cambios. */
  | { rol: "asistente"; bloques: Bloque[]; crudo?: unknown }

export type DefinicionHerramienta = { nombre: string; descripcion: string; esquema: Record<string, unknown> }

export type Respuesta = {
  bloques: Bloque[]
  fin: "fin" | "herramientas" | "tope_tokens" | "rechazo" | "otro"
  crudo: unknown
}

export interface LlmAdapter {
  readonly proveedor: string
  readonly modelo: string
  /** `timeoutMs` permite al ciclo ajustar la llamada al tiempo que le queda al turno. */
  enviar(mensajes: Mensaje[], herramientas: DefinicionHerramienta[], opciones?: { timeoutMs?: number }): Promise<Respuesta>
}
