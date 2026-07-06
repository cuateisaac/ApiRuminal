# APIRuminal

API REST centrada en ganado para recibir telemetria desde una ESP32 con sensor MPU6050, almacenar datos en Firebase Firestore y generar un analisis inicial de inmovilidad, postura y temperatura.

## Documentacion tecnica ampliada

Para una explicacion detallada de arquitectura, modulos, endpoints, dashboard, entrenamiento, Isolation Forest, simulador, cambios implementados y runbook de desarrollo, consulta:

- [docs/documentacion-tecnica-desarrolladores.md](docs/documentacion-tecnica-desarrolladores.md)

## Flujo general

```text
ESP32 + MPU6050 -> WiFi/HTTP -> Express API -> Firestore -> Analisis -> Dashboard/alertas
```

## Endpoints

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| GET | `/health` | Verifica que la API este activa. |
| GET | `/ready` | Verifica conexion con Firestore. |
| POST | `/livestock/telemetry` | Recibe telemetria desde la ESP32. |
| GET | `/livestock/devices?limit=200&cursor=...` | Lista dispositivos registrados. |
| GET | `/livestock/last/:device` | Obtiene el ultimo registro de un dispositivo. |
| GET | `/livestock/history/:device?limit=200&cursor=...` | Obtiene historial de telemetria paginado. |
| GET | `/livestock/analysis/:device?limit=100` | Calcula estado del animal con reglas iniciales y recomendaciones preventivas. |
| POST | `/livestock/assistant/:device` | Genera una respuesta conversacional usando analisis y recomendaciones. |

## Payload esperado

```json
{
  "deviceId": "BOLO-001",
  "animalId": "VACA-001",
  "siniiga": "SIN-ASIGNAR",
  "ax": 0.12,
  "ay": 0.03,
  "az": 9.71,
  "pitch": 1.4,
  "roll": 3.2,
  "magnitud": 9.72,
  "temperature": 38.6,
  "battery": null,
  "rssi": -65,
  "firmwareVersion": "ruminal-wifi-1.0.0",
  "source": "esp32-wifi"
}
```

## Configuracion

1. Crear un proyecto de Firebase con Firestore.
2. Generar una cuenta de servicio en Firebase.
3. Configurar variables de entorno:

```bash
PORT=5000
CORS_ORIGINS=http://localhost:5173,https://tu-frontend.example.com
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=300
FIREBASE_KEY={"type":"service_account","project_id":"tu-proyecto"}
API_KEY=cambia-este-token
DASHBOARD_API_KEY=cambia-este-token-de-lectura
TEMPERATURE_CALIBRATION_OFFSET=0
ML_MODEL_PATH=models/ruminal_model.json
```

`API_KEY` es opcional. Si se configura en el servidor, la ESP32 debe enviar el header `x-api-key` con el mismo valor.
`DASHBOARD_API_KEY` tambien es opcional. Si se configura, las rutas de lectura `/livestock/*` deben enviar `x-dashboard-key`.
`CORS_ORIGINS` acepta una lista separada por comas. Si se omite, la API permite cualquier origen, util para prototipo local.

## Ejecucion local

```bash
npm install
npm start
```

## Despliegue en Render

1. Subir este proyecto a GitHub.
2. Crear un Web Service en Render.
3. Usar:
   - Build command: `npm install`
   - Start command: `npm start`
4. Configurar `FIREBASE_KEY` y, opcionalmente, `API_KEY` en Environment.
5. Actualizar `API_URL` en `arduino/ESP32_Ganado_WiFi_MPU6050.ino`.

## Prueba con curl

```bash
curl -X POST http://localhost:5000/livestock/telemetry \
  -H "Content-Type: application/json" \
  -H "x-api-key: cambia-este-token" \
  -d "{\"deviceId\":\"BOLO-001\",\"ax\":0.1,\"ay\":0.2,\"az\":9.7,\"pitch\":1.2,\"roll\":2.5,\"magnitud\":9.71,\"temperature\":38.5}"
```

## Logica de analisis inicial

El endpoint `/livestock/analysis/:device` usa reglas interpretables para clasificar el estado:

- `NORMAL`: actividad y postura dentro de umbrales esperados.
- `INACTIVA`: mas de 50% de registros con senal estable alrededor de gravedad o datos legacy de magnitud baja.
- `POSIBLE_POSTRACION`: mas de 70% de inmovilidad y mas de 50% de registros con inclinacion lateral anomala.

Tambien reporta indicadores de temperatura elevada o baja cuando la muestra contiene mediciones de temperatura.
La temperatura del MPU6050 se trata como experimental hasta calibrarse; puede ajustarse con `TEMPERATURE_CALIBRATION_OFFSET`.
La respuesta incluye `mlFeatures.summary` y `mlFeatures.windows` con variables por ventana temporal para entrenamiento posterior.

Esta logica es adecuada para un MVP porque permite explicar de forma transparente la deteccion temprana. En una fase posterior puede sustituirse o complementarse con un modelo de aprendizaje automatico entrenado con datos historicos.

## Recomendaciones preventivas

El endpoint `/livestock/analysis/:device` agrega un bloque `recommendations` basado en los textos internos de referencia del proyecto. No cambia los estados del MVP; interpreta `NORMAL`, `INACTIVA` y `POSIBLE_POSTRACION` para proponer:

- causas posibles,
- acciones sugeridas,
- urgencia operativa,
- nota para productor,
- nota para veterinario,
- fuentes internas usadas.

Ejemplo de prueba:

```bash
curl http://localhost:5000/livestock/analysis/BOLO-001?limit=100 \
  -H "x-dashboard-key: cambia-este-token-de-lectura"
```

En la respuesta revisa:

```json
{
  "estado": "INACTIVA",
  "recommendations": {
    "urgency": "media",
    "summary": "...",
    "possibleCauses": [],
    "suggestedActions": []
  }
}
```

## Dataset experimental con datos registrados

El proyecto incluye un flujo para usar la informacion que ya esta en Firestore como dataset experimental inicial. Los comandos leen la estructura `livestock/{deviceId}/telemetry/{registro}`, agregan una etiqueta `estadoEsperado` cuando exista un segmento etiquetado y comparan esa etiqueta contra la misma logica usada por `/livestock/analysis/:device`.

Para una prueba local sin dispositivo, sin API y sin Firestore, genera un dataset simulado con los tres estados del MVP:

```bash
npm run dataset:sample
npm run dataset:validate -- --input dataset/output/sample-telemetry.json --out dataset/output/sample-validation-report.json
npm run dataset:features -- --input dataset/output/sample-telemetry.json --window-seconds 60 --out dataset/output/features.json --csv-out dataset/output/features.csv
```

Este dataset local solo sirve para probar el flujo de analisis y validacion antes de registrar nuevos datos reales.

El comando `dataset:features` transforma registros crudos en ventanas temporales para la etapa posterior de aprendizaje automatico. Cada fila contiene la etiqueta esperada, el estado generado por las reglas y variables como promedio de magnitud, desviacion estandar, porcentaje de inmovilidad, postura lateral, temperatura media y maximos/minimos.

## Entrenamiento de modelo de IA

El entrenamiento se prepara en Python y la API sigue funcionando en Node.js. El script `ml/train_model.py` evalua Arbol de Decision, Random Forest, SVM y k-NN, pero exporta un modelo portable en JSON para que Express pueda usarlo sin ejecutar Python en cada peticion.

Preparar dependencias de Python:

```bash
python -m pip install -r ml/requirements.txt
```

Generar features antes de entrenar:

```bash
npm run dataset:features -- --input dataset/output/sample-telemetry.json --window-seconds 60 --out dataset/output/features.json --csv-out dataset/output/features.csv
```

Preparar automaticamente el dataset actual antes de entrenar:

```bash
npm run ml:prepare
```

Este comando ejecuta:

- pre-etiquetado automatico;
- validacion experimental;
- generacion de `dataset/output/suggested-features.csv`.

Iniciar entrenamiento cuando el dataset este listo:

```bash
npm run ml:train
```

Para monitorear el avance, ejecuta los comandos desde una terminal de Visual Studio Code abierta en:

```bash
C:\Users\isaac\Documents\APIRuminal\APIRuminal
```

El dashboard tambien muestra el estado de preparacion desde `/livestock/ml/status`: segmentos disponibles, features, validacion y si existe `models/ruminal_model.json`.

El entrenamiento genera:

```text
models/ruminal_model.json
models/metrics.json
```

La API carga `models/ruminal_model.json` automaticamente. Si no existe, `/livestock/analysis/:device` sigue respondiendo con reglas y agrega `mlPrediction.status = "model_not_found"`. Puedes cambiar la ruta con:

```bash
ML_MODEL_PATH=models/ruminal_model.json
```

## Asistente conversacional

La API incluye un asistente conversacional opcional para explicar el estado del animal y sugerir acciones preventivas. El endpoint usa el analisis actual del dispositivo y el servicio local de recomendaciones. Si Ollama no esta configurado, responde con un asistente local de respaldo.

Variables:

```bash
ASSISTANT_PROVIDER=local
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=Phi_4_mini_instruct_Q4_K_M_vacas
OLLAMA_TIMEOUT_MS=20000
OLLAMA_TEMPERATURE=0.2
```

Consulta:

```bash
curl -X POST http://localhost:5000/livestock/assistant/BOLO-001 \
  -H "Content-Type: application/json" \
  -H "x-dashboard-key: cambia-este-token-de-lectura" \
  -d "{\"question\":\"Que debo revisar en este animal?\",\"limit\":100}"
```

Para usar Ollama, instala y ejecuta Ollama localmente, crea o descarga el modelo y configura:

```bash
ASSISTANT_PROVIDER=ollama
OLLAMA_MODEL=Phi_4_mini_instruct_Q4_K_M_vacas
```

## Alertas por correo

La API incluye un modulo opcional de notificaciones para alertar cuando el estado calculado sea `POSIBLE_POSTRACION`. El envio se ejecuta al recibir telemetria nueva y tambien puede probarse manualmente desde una ruta de test.

Variables:

```bash
NOTIFICATIONS_ENABLED=true
NOTIFICATIONS_DRY_RUN=false
CORREO_REMITENTE=tu-correo@gmail.com
CORREO_PASSWORD=tu-app-password
ALERT_EMAIL_TO=veterinario@example.com,productor@example.com
ALERT_COOLDOWN_MINUTES=60
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
```

Para probar sin enviar correo real:

```bash
curl -X POST http://localhost:5000/livestock/alerts-demo/BOLO-DEMO-003 \
  -H "Content-Type: application/json" \
  -d "{\"dryRun\":true,\"force\":true}"
```

Para evaluar un dispositivo real registrado en Firestore sin enviar correo:

```bash
curl -X POST http://localhost:5000/livestock/alerts/test/BOLO-002 \
  -H "Content-Type: application/json" \
  -H "x-dashboard-key: cambia-este-token-de-lectura" \
  -d "{\"dryRun\":true,\"force\":true,\"limit\":100}"
```

Si `dryRun` es `false`, la API intentara enviar el correo por SMTP. El cooldown evita repetir alertas del mismo dispositivo durante el periodo definido en `ALERT_COOLDOWN_MINUTES`.

Archivo de etiquetas:

- Usa `dataset/labels.example.json` como referencia.
- Crea un archivo local `dataset/labels.json` con bloques por dispositivo y rango de tiempo.
- Los estados soportados para el MVP son `NORMAL`, `INACTIVA` y `POSIBLE_POSTRACION`.
- Los registros que no coincidan con ningun bloque quedan como `SIN_ETIQUETA`.

Ejemplo de segmento:

```json
{
  "name": "BOLO-001 normal prueba 1",
  "deviceId": "BOLO-001",
  "estadoEsperado": "NORMAL",
  "startAt": "2026-07-02T10:00:00.000Z",
  "endAt": "2026-07-02T10:10:00.000Z"
}
```

Auditar la base actual:

```bash
npm run dataset:audit -- --limit-per-device 5000
```

Si no tienes `FIREBASE_KEY` local, puedes leer los datos mediante la API desplegada:

```bash
npm run dataset:audit -- --source api --api-url https://apiruminal.onrender.com --limit-per-device 5000
```

Si las rutas de lectura estan protegidas, agrega el token:

```bash
npm run dataset:audit -- --source api --dashboard-key tu-dashboard-key
```

Auditar aplicando etiquetas:

```bash
npm run dataset:audit -- --labels dataset/labels.json --out dataset/output/audit.json
```

Generar pre-etiquetas automaticas con los datos registrados:

```bash
npm run dataset:suggest-labels -- --source api --api-url https://apiruminal.onrender.com --limit-per-device 5000 --out dataset/output/suggested-labels.json
```

El archivo `dataset/output/suggested-labels.json` contiene pseudo-etiquetas con `confidence`, `confidenceLevel`, indicadores y `needsHumanReview: true`. Sirve para probar el flujo tecnico y preparar revision, pero no debe tratarse como verdad clinica definitiva sin validacion visual.

El reporte de esta validacion queda en `docs/reporte-validacion-experimental.md`.

Exportar dataset JSON:

```bash
npm run dataset:export -- --labels dataset/labels.json --out dataset/output/telemetry-dataset.json
```

Exportar usando la API en lugar de credenciales Firebase:

```bash
npm run dataset:export -- --source api --labels dataset/labels.json --out dataset/output/telemetry-dataset.json
```

Exportar dataset CSV:

```bash
npm run dataset:export -- --labels dataset/labels.json --format csv --out dataset/output/telemetry-dataset.csv
```

Validar escenarios etiquetados:

```bash
npm run dataset:validate -- --input dataset/output/telemetry-dataset.json --out dataset/output/validation-report.json
```

Tambien puedes validar directo contra la API:

```bash
npm run dataset:validate -- --source api --labels dataset/labels.json --out dataset/output/validation-report.json
```

El reporte de validacion indica registros etiquetados, registros sin etiqueta, escenarios evaluados, escenarios correctos/fallidos y matriz de confusion entre `estadoEsperado` y `estadoGenerado`.
