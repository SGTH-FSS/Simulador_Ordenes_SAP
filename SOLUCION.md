# Solución · Agente "Órdenes de Compra SAP"

## 1. Problema

La analista administrativa digita a mano cada orden de compra en SAP y valida de memoria quién puede aprobar qué. Eso cuesta tiempo, deja pasar errores de centro de costo y no permite medir cuántas OC se crean después de la factura. Le duele a administración, a contabilidad y a la dirección.

## 2. Arquitectura

```
Chat (src/app/page.tsx) ──POST /api/chat──▶ Backend sin estado (src/app/api/chat/route.ts)
                                              │
                                              ├─ Ciclo del agente (src/agent/loop.ts)
                                              │     ├─ Adaptador LLM (src/llm/adapter.ts → anthropic.ts)
                                              │     └─ Registro de herramientas con validación zod (src/tools/registry.ts)
                                              │
                                              └─ Herramientas oc_* (src/tools/oc.ts) ──▶ dominio (src/oc/*) ──▶ SapAdapter (src/sap/mock.ts)
                                                        │                                                      │
                                                 fixtures/ (solo lectura)                                out/ o /tmp/out (escritura)
```

- **Comportamiento:** `agent/prompt.md`.
- **Conocimiento:** `src/knowledge/ordenes-compra.md`.
- **Ejecución:** `src/tools/oc.ts` y `src/oc/`.

El front conserva el historial y lo envía completo en cada turno. El backend no guarda conversaciones.

## 3. Ciclo del agente

1. El backend arma el prompt de sistema con el comportamiento y el conocimiento, y envía el historial al modelo junto con las cinco herramientas.
2. Mientras el modelo pida herramientas, el backend valida los argumentos con zod, ejecuta, registra la llamada en `out/log.jsonl` y devuelve el resultado. El tope es de 25 iteraciones y hay un presupuesto de 50 segundos por turno, dentro de los 60 que permite Vercel. Cada llamada al modelo recibe como tiempo máximo lo que queda del presupuesto, sin reintentos. Si el proveedor falla a mitad de turno, el chat muestra el error y conserva las herramientas ya ejecutadas.
3. **Confirmación humana:** `needsConfirmation` se calcula desde los resultados de las herramientas, no desde el texto del modelo. `oc_crear` con `confirmado = true` solo se respeta si el último mensaje del usuario es un "sí" explícito justo después de un turno que pidió confirmación. Si no, el backend lo fuerza a `false`.
4. **Sin confianza en el modelo:** todas las herramientas releen el caso desde `fixtures/` y recalculan validación y payload. Los paquetes o payloads que envíe el modelo se ignoran, así que no puede "arreglar" montos.

## 4. Matriz de controles

| Regla | Implementación (`src/oc/reglas.ts`) |
|---|---|
| RC1 | Busca por NIT normalizado y, sin NIT, por nombre normalizado. Bloquea si no existe o está inactivo. |
| RC2 | Exige aprobación con "aprobado" (sin distinguir mayúsculas) y remitente entre los aprobadores del centro. Los correos se comparan sin tildes. |
| RC3 | Solo se evalúa si RC2 pasa: `valor_total ≤ tope` del aprobador. |
| RC4 | El centro debe existir y la subárea pertenecer a él. |
| RC5 | Diferencia relativa con la cotización mayor a 2 %, o cotización ausente: confirmación con ambos valores. |
| RC6 | Sin IVA: deriva `indicador_iva_default` y pide confirmación. Requiere proveedor válido. |
| RC7 | Sin condiciones de pago: deriva `condiciones_pago_default` y solo informa. |
| RC8 | Factura con fecha de emisión anterior a la solicitud: `retroactiva = true` y confirmación. |
| RC9 | Aprobación anterior a la solicitud: confirmación. Las fechas se comparan por día. |
| RC10 | `|cantidad × valor_unitario − valor_total| > 1`: bloqueo. |

`oc_crear` revalida, aplica la idempotencia por `solicitud_id`, exige confirmación cuando corresponde y escribe una fila en `out/control.csv` por cada intento: creada, idempotente, bloqueada o pendiente.

## 5. Adaptador SAP real (diseño)

- **Opción:** OData `API_PURCHASEORDER_PROCESS_SRV` de S/4HANA, expuesto a través de SAP Integration Suite o SAP BTP Connectivity si el sistema es on-premise. Es la API estándar y liberada para órdenes de compra, con validaciones de SAP y sin desarrollo ABAP. Si el sistema es ECC, la alternativa es RFC con `BAPI_PO_CREATE1` mediante un conector.
- **Mapeo:**
  - La cabecera lleva `CompanyCode = sociedad`, `PurchasingOrganization = organizacion_compras`, `Supplier = proveedor.codigo_sap`, `DocumentCurrency = moneda` y `PaymentTerms = condiciones_pago`.
  - Cada posición lleva `PurchaseOrderItem = numero`, `PurchaseOrderItemText = descripcion`, `OrderQuantity`, `PurchaseOrderQuantityUnit` (UN, H o MES mapeadas a las unidades ISO de SAP), `NetPriceAmount`, `TaxCode = indicador_iva` y la imputación `AccountAssignmentCategory = K` con `CostCenter`.
  - La subárea va a un campo de imputación o de cliente acordado con contabilidad.
  - La evidencia se adjunta con el servicio de adjuntos (`API_CV_ATTACHMENT_SRV`) y su hash.
- **Autenticación:** OAuth 2.0 client credentials de un usuario técnico con rol mínimo de creación de OC. Las credenciales viven en el gestor de secretos del backend o en el destino de BTP, nunca en el agente ni en el prompt.
- **Idempotencia y errores parciales:** antes de crear se busca una OC por la referencia externa (`solicitud_id` en un campo de referencia del encabezado). Cada intento lleva un identificador de solicitud. Si SAP responde con error parcial o se agota el tiempo, no se reintenta a ciegas: se consulta por referencia y, si la OC no existe, se reintenta con backoff. Si existe, se devuelve su número.
- **Plan B sin conexión:** el agente ya produce el payload validado. Puede exportarlo como archivo de carga masiva (CSV o LSMW) o como una ficha lista para pegar en ME21N, con la evidencia y la trazabilidad adjuntas. La analista deja de validar y solo pega.

## 6. OC retroactivas

El agente marca `retroactiva = true` en `out/control.csv` cuando la factura llega antes que la solicitud, como en `sol-005`. Así se obtiene el porcentaje de OC retroactivas por período y por área. Recomendación a la dirección: publicar el indicador mensual, exigir la OC antes de recibir bienes o servicios desde cierto monto y, para compras recurrentes, usar contratos marco u órdenes abiertas que eliminen la OC posterior a la factura.

## 7. Cobertura

| Historia | Estado | Nota |
|---|---|---|
| HU-1 Leer paquete | Hecho | Los adjuntos ausentes se reportan en `faltantes`. |
| HU-2 Validar | Hecho | RC1 a RC10 con código, mensaje y acción sugerida. |
| HU-3 Payload | Hecho | Validado con zod y con trazabilidad por campo. |
| HU-4 Evidencia | Hecho | `out/<caso>/aprobacion.txt` con sha256. |
| HU-5 Crear OC | Hecho | Numeración desde 4500000001, idempotencia y log de control. |
| HU-6 Errores | Hecho | `{ ok: false, error }` legible. Los errores del proveedor LLM se traducen a lenguaje claro. |

**Supuestos tomados:**

- El precio unitario de la OC es el de la solicitud, que es lo aprobado. La diferencia con la cotización queda en las excepciones.
- Las herramientas releen el caso desde `fixtures/` y no confían en los datos que envíe el modelo.
- Solo `oc_crear` escribe en `control.csv`.
- `demo.ts` y las pruebas usan el soporte nativo de TypeScript de Node 22.18 o superior.

**Falta para producción:**

- Conector SAP real.
- Persistencia durable, porque `/tmp` es efímero en Vercel.
- Autenticación y roles.
- Límite de uso por usuario o IP.
- Lectura de Excel y PDF reales.
- Evidencia en PDF firmada.
