# Simulador de Órdenes de Compra SAP

Agente conversacional que lee un paquete de compra (correo, solicitud, cotización, aprobación y factura), lo valida contra los maestros, construye la orden de compra y la crea en un SAP simulado. La especificación está en [PRD.md](PRD.md) y el diseño en [SOLUCION.md](SOLUCION.md).

**URL de prueba:** https://simulador-ordenes-sap.vercel.app

## Requisitos

- Node.js 22.18 o superior. `demo.ts` y las pruebas usan el soporte nativo de TypeScript de Node, sin compiladores extra.

## Levantar en local

```bash
npm install
cp .env.example .env.local   # completa ANTHROPIC_API_KEY y LLM_MODEL
npm run dev                  # http://localhost:3000
```

## Variables de entorno

| Variable | Obligatoria | Uso |
|---|---|---|
| `ANTHROPIC_API_KEY` | Sí (solo para el chat) | Clave del proveedor LLM. Vive solo en el backend. |
| `LLM_MODEL` | Sí | Modelo, por ejemplo `claude-opus-5-5`. |
| `LLM_EFFORT` | No | Esfuerzo del modelo (`low` por defecto). |
| `LLM_MAX_TOKENS` | No | Tope de tokens por respuesta (4096). |
| `LLM_TIMEOUT_MS` | No | Tiempo máximo por llamada al proveedor (45000). |
| `AGENT_MAX_ITER` | No | Tope de iteraciones herramienta → modelo por turno (25). |
| `AGENT_MAX_MESSAGES` | No | Máximo de mensajes por conversación (40). |
| `OUT_DIR` | No | Directorio de salida. Por defecto `out/` en local y `/tmp/out` en Vercel. |

## Verificación sin modelo

```bash
npm run demo   # procesa los 6 casos, muestra idempotencia de sol-001 y la confirmación de sol-004
npm test       # casos de la sección 7.6 y ciclo del agente con un modelo simulado, sin red
```

Las salidas quedan en `out/`: `sap/ordenes.jsonl`, `control.csv`, `log.jsonl` y, por caso, `aprobacion.txt` y `trazabilidad.json`.

## API

- `POST /api/chat` con `{ sessionId, messages[] }` devuelve `{ reply, toolCalls[], needsConfirmation }`.
- `GET /api/health` devuelve `{ ok: true, provider, model }` sin exponer claves.

## Despliegue

Vercel, desde la rama `main` de este repositorio, con el build estándar de Next.js. El estado del SAP simulado vive en `/tmp` y puede reiniciarse entre invocaciones.
