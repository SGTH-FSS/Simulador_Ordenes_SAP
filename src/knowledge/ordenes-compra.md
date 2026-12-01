## Proceso de órdenes de compra en Cordillera Tech

Cada compra llega por correo con tres piezas: la solicitud (Excel normalizado a `solicitud.json`), la cotización del proveedor (`cotizacion.txt`) y el correo de aprobación del líder (`aprobacion.json`). En el caso retroactivo llega también la factura (`factura.txt`).

La OC se crea en SAP con: proveedor (código SAP), descripción (máximo 40 caracteres), centro de costo y subárea, cantidad, unidad, precio unitario, indicador de IVA, condiciones de pago y aprobador, con el correo de aprobación como evidencia.

## Controles

| Regla | Qué verifica | Efecto |
|---|---|---|
| RC1 | El proveedor existe en el maestro (por NIT, o por nombre si no hay NIT) y está activo. | Bloqueo |
| RC2 | Hay aprobación, contiene "Aprobado" y viene de un aprobador del centro de costo. | Bloqueo |
| RC3 | El valor total no supera el tope del aprobador. | Bloqueo |
| RC4 | La subárea pertenece al centro de costo. | Bloqueo |
| RC5 | La cotización no difiere más de 2 % de la solicitud; sin cotización también pide confirmación. | Confirmación |
| RC6 | Sin indicador de IVA se toma el del proveedor. | Confirmación + derivado |
| RC7 | Sin condiciones de pago se toman las del proveedor. | Derivado informado |
| RC8 | Factura anterior a la solicitud: OC retroactiva, se mide en el log de control. | Confirmación |
| RC9 | La aprobación no puede ser anterior a la solicitud. | Confirmación |
| RC10 | Cantidad × valor unitario = valor total (± 1). | Bloqueo |

## Códigos frecuentes

- Indicadores de IVA: C0 exento (0 %), C1 general (19 %), C2 reducido (5 %).
- Condiciones de pago: Z000 contado, Z015 15 días, Z030 30 días, Z060 60 días.
- Sociedad y organización de compras: 1000.
- Los números de OC del SAP simulado empiezan en 4500000001. Crear dos veces la misma solicitud devuelve el número existente.

## OC retroactivas

Una OC es retroactiva cuando la factura llegó antes que la solicitud. Se crea solo con confirmación y queda marcada `retroactiva = true` en `out/control.csv` para que la dirección mida el desvío del proceso.
