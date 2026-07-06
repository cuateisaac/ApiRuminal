# Reporte de validacion experimental con datos registrados

Proyecto: APIRuminal  
Fecha de generacion de datos: 2026-07-03  
Fuente: API desplegada `https://apiruminal.onrender.com`  
Archivo base de pre-etiquetado: `dataset/output/suggested-labels.json`

## Resumen ejecutivo

Se realizo una validacion experimental inicial usando informacion ya registrada en la base de datos del proyecto. El objetivo fue probar el flujo tecnico completo sin integrar todavia el dispositivo fisico: lectura de datos, pre-etiquetado automatico, validacion contra reglas, generacion de variables para IA y preparacion del dataset para etapas posteriores.

El proceso genero 3 segmentos pseudo-etiquetados con confianza suficiente, todos del dispositivo `BOLO-002`:

| Estado | Registros | Confianza | Nivel |
| --- | ---: | ---: | --- |
| `POSIBLE_POSTRACION` | 167 | 0.98 | alta |
| `INACTIVA` | 190 | 0.76 | media |
| `NORMAL` | 143 | 0.93 | alta |

En total se leyeron 510 registros. De ellos, 500 quedaron cubiertos por segmentos sugeridos y 10 quedaron sin etiqueta porque pertenecen a una ventana pequena que no cumple el minimo configurado de 20 registros.

La validacion contra las reglas actuales obtuvo 3 escenarios correctos de 3 evaluados. Esta exactitud debe interpretarse como validacion tecnica del flujo, no como validacion clinica independiente, porque las pseudo-etiquetas fueron generadas con reglas automaticas del mismo sistema.

## Objetivo

Validar si los datos registrados actualmente permiten construir un dataset experimental inicial para continuar el desarrollo del sistema sin depender todavia de la integracion del dispositivo fisico.

Los objetivos especificos fueron:

- identificar ventanas temporales con comportamiento consistente;
- asignar etiquetas sugeridas usando los estados definidos del MVP;
- calcular confianza por segmento;
- validar que el analisis por reglas reproduzca las etiquetas sugeridas;
- generar variables por ventana para el futuro entrenamiento de modelos supervisados;
- documentar limitaciones antes de entrenar IA.

## Alcance

Este reporte cubre solamente los estados definidos para el MVP:

- `NORMAL`;
- `INACTIVA`;
- `POSIBLE_POSTRACION`.

No se agregaron estados clinicos nuevos. Tampoco se entreno el modelo de IA. El entrenamiento queda preparado, pero no iniciado, porque el dataset todavia es reducido y las etiquetas son automaticas.

## Fuente de datos

Los datos se consultaron desde la API desplegada usando el comando:

```bash
npm run dataset:suggest-labels -- --source api --api-url https://apiruminal.onrender.com --limit-per-device 5000 --out dataset/output/suggested-labels.json --confidence-threshold 0.65
```

Parametros principales:

| Parametro | Valor |
| --- | --- |
| Fuente | API |
| URL | `https://apiruminal.onrender.com` |
| Limite por dispositivo | 5000 registros |
| Ventana temporal | 60 segundos |
| Minimo de registros por ventana | 20 |
| Umbral minimo de confianza | 0.65 |

## Metodologia

El flujo aplicado fue:

1. Leer dispositivos y registros desde la API.
2. Ordenar los registros por dispositivo y fecha.
3. Dividir los registros en ventanas temporales de 60 segundos.
4. Omitir ventanas con menos de 20 registros.
5. Analizar cada ventana con `analyzeTelemetry`.
6. Asignar una etiqueta sugerida segun los estados del MVP.
7. Calcular una confianza automatica usando inmovilidad, postura lateral, temperatura y tamano de muestra.
8. Marcar cada segmento como `needsHumanReview: true`.
9. Validar las etiquetas sugeridas contra el analisis por reglas.
10. Generar features por ventana para la etapa posterior de aprendizaje automatico.

## Criterios de interpretacion

La clasificacion se basa en los mismos criterios del analisis actual:

| Estado | Criterio operativo |
| --- | --- |
| `NORMAL` | Baja inmovilidad, ausencia de postura lateral persistente y sin alerta dominante. |
| `INACTIVA` | Inmovilidad por encima del umbral esperado, sin cumplir condicion critica de postracion. |
| `POSIBLE_POSTRACION` | Inmovilidad alta combinada con postura lateral anomala persistente. |

La confianza no representa certeza clinica. Representa consistencia de los datos con las reglas del sistema.

## Resultados del pre-etiquetado

Archivo generado:

```text
dataset/output/suggested-labels.json
```

Resumen:

| Indicador | Resultado |
| --- | ---: |
| Registros de entrada | 510 |
| Ventanas evaluadas | 3 |
| Ventanas omitidas por muestra pequena | 1 |
| Segmentos sugeridos entrenables | 3 |
| Segmentos para revision | 0 |
| Estados cubiertos | 3 |

Segmentos detectados:

| Segmento | Dispositivo | Estado sugerido | Inicio | Fin | Registros | Confianza |
| --- | --- | --- | --- | --- | ---: | ---: |
| BOLO-002 auto posible_postracion ventana 001 | `BOLO-002` | `POSIBLE_POSTRACION` | 2026-06-15T19:10:47.722Z | 2026-06-15T19:11:47.515Z | 167 | 0.98 |
| BOLO-002 auto inactiva ventana 002 | `BOLO-002` | `INACTIVA` | 2026-06-15T19:11:47.796Z | 2026-06-15T19:12:47.685Z | 190 | 0.76 |
| BOLO-002 auto normal ventana 003 | `BOLO-002` | `NORMAL` | 2026-06-15T19:12:47.997Z | 2026-06-15T19:13:32.376Z | 143 | 0.93 |

## Validacion experimental

La validacion se ejecuto con:

```bash
npm run dataset:validate -- --source api --api-url https://apiruminal.onrender.com --labels dataset/output/suggested-labels.json --out dataset/output/suggested-validation-report.json
```

Resultado:

| Indicador | Resultado |
| --- | ---: |
| Registros totales | 510 |
| Registros pseudo-etiquetados | 500 |
| Registros sin etiqueta | 10 |
| Escenarios evaluados | 3 |
| Escenarios correctos | 3 |
| Escenarios fallidos | 0 |
| Exactitud por escenario | 100% |

Matriz de confusion:

| Estado esperado | Generado como `NORMAL` | Generado como `INACTIVA` | Generado como `POSIBLE_POSTRACION` |
| --- | ---: | ---: | ---: |
| `NORMAL` | 1 | 0 | 0 |
| `INACTIVA` | 0 | 1 | 0 |
| `POSIBLE_POSTRACION` | 0 | 0 | 1 |

## Indicadores por segmento

| Estado | Inmovilidad | Postura lateral | Fiebre | Hipotermia | Nivel de alerta |
| --- | ---: | ---: | ---: | ---: | --- |
| `NORMAL` | 0.70% | 0.00% | 5.59% | 0.00% | normal |
| `INACTIVA` | 93.68% | 41.05% | 6.32% | 0.00% | warning |
| `POSIBLE_POSTRACION` | 100.00% | 100.00% | 5.39% | 0.00% | critical |

Interpretacion:

- La ventana `NORMAL` muestra baja inmovilidad y ausencia de postura lateral.
- La ventana `INACTIVA` muestra inmovilidad alta, pero la postura lateral no supera el umbral critico de postracion.
- La ventana `POSIBLE_POSTRACION` muestra inmovilidad total y postura lateral total, por lo que debe tratarse como alerta preventiva critica.

## Features generadas para IA

La generacion de variables se ejecuto con:

```bash
npm run dataset:features -- --source api --api-url https://apiruminal.onrender.com --labels dataset/output/suggested-labels.json --window-seconds 60 --out dataset/output/suggested-features.json --csv-out dataset/output/suggested-features.csv
```

Archivos generados:

```text
dataset/output/suggested-features.json
dataset/output/suggested-features.csv
```

Resumen:

| Indicador | Resultado |
| --- | ---: |
| Registros de entrada | 510 |
| Registros omitidos sin etiqueta | 10 |
| Filas de features | 3 |
| Estados representados | 3 |

Variables generadas por ventana:

- promedio de magnitud;
- desviacion estandar de magnitud;
- intensidad media de movimiento;
- temperatura promedio, minima y maxima;
- promedio y maximo de roll absoluto;
- promedio de pitch;
- porcentaje de inmovilidad;
- porcentaje de postura lateral;
- porcentaje de fiebre;
- porcentaje de hipotermia;
- cantidad de registros con temperatura.

## Limitaciones

La validacion es util para comprobar el flujo tecnico, pero tiene limitaciones importantes:

- Las etiquetas son pseudo-etiquetas generadas por reglas, no etiquetas clinicas confirmadas.
- El 100% de exactitud no demuestra capacidad predictiva independiente; demuestra consistencia entre el pre-etiquetado y el analisis por reglas.
- Solo hay 3 ventanas fuertes, una por estado, lo cual es insuficiente para entrenar un modelo supervisado robusto.
- Todos los segmentos entrenables provienen de `BOLO-002`; falta diversidad de dispositivos, animales, dias y condiciones.
- La temperatura del MPU6050 aparece como dato no calibrado, por lo que debe usarse solo como indicador complementario.
- Los 10 registros de `BOLO-001` fueron omitidos por muestra pequena.

## Conclusion

El sistema ya puede usar datos registrados para construir un dataset experimental inicial sin integrar todavia el dispositivo fisico. El flujo de pre-etiquetado, validacion y generacion de features funciona correctamente.

Sin embargo, el dataset actual todavia no es suficiente para entrenar formalmente el modelo de IA supervisada. Lo correcto es usar estos resultados para demostrar el avance tecnico, probar la API y preparar el pipeline de entrenamiento, pero mantener el entrenamiento final pendiente hasta contar con mas datos reales o etiquetas revisadas por observacion directa.

## Siguiente paso recomendado

El siguiente paso tecnico recomendado es implementar alertas/notificaciones cuando el analisis detecte `POSIBLE_POSTRACION`.

En paralelo, para avanzar hacia entrenamiento IA, se recomienda:

1. Revisar manualmente los 3 segmentos sugeridos.
2. Copiar a `dataset/labels.json` solo los segmentos aceptados.
3. Registrar o importar mas ventanas reales de cada estado.
4. Repetir `dataset:suggest-labels`, `dataset:validate` y `dataset:features`.
5. Entrenar el modelo solo cuando haya suficientes ventanas validadas por estado.

## Comandos de reproduccion

```bash
cd "C:\Users\isaac\Documents\APIRuminal\APIRuminal"
```

```bash
npm run dataset:suggest-labels -- --source api --api-url https://apiruminal.onrender.com --limit-per-device 5000 --out dataset/output/suggested-labels.json --confidence-threshold 0.65
```

```bash
npm run dataset:validate -- --source api --api-url https://apiruminal.onrender.com --labels dataset/output/suggested-labels.json --out dataset/output/suggested-validation-report.json
```

```bash
npm run dataset:features -- --source api --api-url https://apiruminal.onrender.com --labels dataset/output/suggested-labels.json --window-seconds 60 --out dataset/output/suggested-features.json --csv-out dataset/output/suggested-features.csv
```
