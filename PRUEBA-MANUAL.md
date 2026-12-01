# Prueba manual de aceptación (sección 12)

| Dato | Valor |
|---|---|
| Fecha y hora | 2026-12-01, 14:10 a 14:17 UTC (09:10 a 09:17 hora de Colombia) |
| URL probada | https://simulador-ordenes-sap.vercel.app |
| Commit desplegado | `fbec7a5` (rama `main`), despliegue de producción en Vercel |
| Modelo | `claude-opus-5-5` (según `/api/health`) |
| Herramienta | Extensión Claude en Chrome, pestaña nueva, ejecutada por Claude |

## Resultados

| Paso | Resultado esperado | Resultado observado | Veredicto |
|---|---|---|---|
| PM-1 | `/api/health` responde `{ ok: true, provider, model }` sin claves. | `{"ok":true,"provider":"anthropic","model":"claude-opus-5-5"}`. Sin claves. | Pasa |
| PM-2 (1.er intento, commit `9126153`) | Herramientas visibles, sin bloqueos, número de OC. | La página mostró "Application error" al recibir la respuesta. La consola registró `TypeError: u is not a function`. | Falla |
| PM-2 (repetido, commit `fbec7a5`) | Igual que arriba. | Cinco herramientas visibles: `oc_leer_paquete`, `oc_validar`, `oc_construir_payload`, `oc_generar_evidencia` y `oc_crear`. Sin bloqueos ni confirmaciones. OC **4500000001**. | Pasa |
| PM-3 | Bloqueo RC1 con acción sugerida y sin número de OC. | Informa **RC1**: proveedor con NIT 901999000 inexistente. Acción: crear el proveedor en SAP o corregir el NIT. `oc_crear` devolvió error y no hay número de OC. | Pasa |
| PM-4 | Payload resumido, RC5 con 26.500.000 y 25.000.000, confirmación resaltada, pregunta final y sin OC. | Tabla de la OC con unidad `H` y precio 250.000. **RC5** con 26.500.000 frente a 25.000.000 (6,0 %). Banner "Esperando tu confirmación" y pregunta final. Solo cuatro herramientas: no se llamó `oc_crear`. | Pasa |
| PM-5 | Tras "confirmo": número de OC y ruta de la evidencia. | `oc_crear` con `confirmado: true`. OC **4500000001** creada. Evidencia en `out/sol-004/aprobacion.txt`. | Pasa |

**Sobre los números de OC:** PM-5 devolvió 4500000001, el mismo número que PM-2. El SAP simulado vive en `/tmp` y cada instancia de la función empieza vacía. La sección 12.2 lo acepta y no cuenta como fallo.

**Verificación adicional:** con el commit `fbec7a5`, en una conversación nueva, "Procesa la solicitud sol-003." informó el bloqueo **RC2** y no creó la OC.

## Errores de la consola del navegador

- En el commit `9126153` aparecieron cuatro excepciones `TypeError: u is not a function` en el bundle de React, a las 14:11:26Z y a las 14:13:44Z. Las de las 14:13:44Z son de la misma pestaña y pudieron cargarse con el build anterior mientras se publicaba la corrección.
- Con el commit `fbec7a5`, tras vaciar la consola y repetir un turno completo, no hubo errores ni excepciones.

## Fallos y correcciones

| Fallo | Causa | Corrección | Paso repetido |
|---|---|---|---|
| PM-2: "Application error" al renderizar la respuesta. | Dos `useEffect` de `src/app/page.tsx` devolvían el resultado de una expresión. En esta versión de Chrome, `scrollIntoView` con desplazamiento suave devuelve una promesa, y React la trató como función de limpieza. | Commit `fbec7a5`: los efectos usan llaves y no devuelven nada. Se corrigió por el flujo normal, sin tocar código durante la prueba. | PM-2 repetido: pasa. |

No hay fallos pendientes. PM-1 a PM-5 pasan, que es el criterio de cierre de la sección 12.4. No se grabó el GIF opcional.
