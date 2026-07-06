# APIRuminal - Documentacion tecnica para desarrolladores

Fecha de corte: 2026-07-05

Este documento describe el estado actual del sistema APIRuminal, los modulos implementados, como interactuan, como se entrena y ejecuta la IA, como funciona la deteccion de anomalias, como se generan datos virtuales y que cambios se han incorporado durante esta etapa de desarrollo.

El objetivo es que otro desarrollador pueda tomar el proyecto, entender su arquitectura y continuar sin depender del historial de conversacion.

---

## 1. Resumen Ejecutivo

APIRuminal es un sistema de monitoreo ruminal bovino basado en telemetria enviada por dispositivos tipo bolo/ESP32 con MPU6050. El backend recibe lecturas, las almacena en Firebase Firestore, calcula estados preventivos, ejecuta modelos de IA y expone la informacion a un dashboard React.

El sistema actual ya no es solo una API de recepcion de datos. Actualmente incluye:

- API REST Node.js/Express.
- Persistencia en Firebase Firestore.
- Dashboard React/Vite modular.
- Analisis por reglas preventivas.
- Recomendaciones operativas.
- Asistente conversacional local/Ollama.
- Notificaciones por correo.
- Flujo de dataset experimental desde datos registrados.
- Entrenamiento de modelos supervisados.
- Modelo portable para inferencia en Node.js.
- Deteccion de anomalias con Isolation Forest.
- Panel de entrenamiento desde la interfaz.
- Simulador de bolo virtual con escenarios.
- Actualizacion en vivo de la vaca seleccionada.

Flujo general:

```text
ESP32 o simulador
  -> POST /livestock/telemetry
  -> Firestore
  -> analisis por reglas
  -> modelo supervisado
  -> Isolation Forest
  -> recomendaciones / alertas / asistente / dashboard
```

---

## 2. Stack Tecnico

### Backend

- Node.js >= 20
- Express 5
- Firebase Admin SDK
- Firestore
- Helmet
- CORS
- Express Rate Limit
- Nodemailer

### Frontend

- React 19
- Vite
- Font Awesome
- SweetAlert2
- CSS propio en `frontend/src/styles.css`

### Machine Learning

- Python
- pandas
- numpy
- scikit-learn
- Modelos evaluados:
  - Decision Tree
  - Random Forest
  - SVM
  - k-NN
  - Isolation Forest

### Dispositivo

- ESP32
- MPU6050
- WiFi/HTTP
- Sketch en `arduino/ESP32_Ganado_WiFi_MPU6050.ino`

---

## 3. Estructura Principal del Proyecto

```text
APIRuminal/
  arduino/
    ESP32_Ganado_WiFi_MPU6050.ino

  dataset/
    labels.example.json
    output/

  docs/
    documentacion-tecnica-desarrolladores.md
    reporte-validacion-experimental.md

  frontend/
    src/
      App.jsx
      components/
      lib/
      styles.css

  ml/
    train_model.py
    requirements.txt

  models/
    ruminal_model.json
    anomaly_model.json
    metrics.json

  scripts/
    dataset.js
    ml-prepare.js

  src/
    config/env.js
    firebase.js
    middleware/apiKey.js
    routes/livestock.js
    services/
    utils/validation.js

  test/
```

---

## 4. Variables de Entorno

Archivo de referencia: `.env.example`

### API y seguridad

```env
PORT=5000
CORS_ORIGINS=http://localhost:5173,https://tu-frontend.example.com
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=300
FIREBASE_KEY={"type":"service_account","project_id":"tu-proyecto"}
API_KEY=cambia-este-token
DASHBOARD_API_KEY=cambia-este-token-de-lectura
```

Uso:

- `FIREBASE_KEY`: JSON completo de la cuenta de servicio de Firebase.
- `API_KEY`: protege escritura de telemetria desde dispositivos. Header: `x-api-key`.
- `DASHBOARD_API_KEY`: protege lecturas/admin del dashboard. Header: `x-dashboard-key`.

Si `API_KEY` o `DASHBOARD_API_KEY` no existen, las rutas quedan abiertas para desarrollo local.

### Analisis y modelos

```env
TEMPERATURE_CALIBRATION_OFFSET=0
ML_MODEL_PATH=models/ruminal_model.json
ANOMALY_MODEL_PATH=models/anomaly_model.json
```

### Entrenamiento desde panel

```env
PYTHON_BIN=python
TRAINING_DATASET_SOURCE=firestore
DATASET_API_URL=https://apiruminal.onrender.com
TRAINING_LIMIT_PER_DEVICE=5000
DATASET_WINDOW_SECONDS=60
DATASET_MIN_RECORDS_PER_WINDOW=20
DATASET_CONFIDENCE_THRESHOLD=0.65
```

El entrenamiento puede leer:

- `firestore`: si el backend tiene `FIREBASE_KEY`.
- `api`: si no hay llave local, usando `DATASET_API_URL`.

### Simulador

```env
SIMULATOR_API_URL=https://apiruminal.onrender.com
SIMULATOR_API_KEY=cambia-este-token-de-escritura
```

Si el backend local tiene `FIREBASE_KEY`, el simulador escribe directo en Firestore. Si no la tiene, puede enviar las lecturas generadas a una API configurada.

### Asistente

```env
ASSISTANT_PROVIDER=local
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=Phi_4_mini_instruct_Q4_K_M_vacas
OLLAMA_TIMEOUT_MS=20000
OLLAMA_TEMPERATURE=0.2
```

### Notificaciones

```env
NOTIFICATIONS_ENABLED=false
NOTIFICATIONS_DRY_RUN=true
CORREO_REMITENTE=tu-correo@gmail.com
CORREO_PASSWORD=tu-app-password
ALERT_EMAIL_TO=veterinario@example.com,productor@example.com
ALERT_COOLDOWN_MINUTES=60
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
```

---

## 5. Modelo de Datos en Firestore

Coleccion principal:

```text
livestock/{deviceId}
```

Documento de dispositivo:

```json
{
  "deviceId": "BOLO-001",
  "animalId": "VACA-001",
  "siniiga": "SIN-0001",
  "lastSeenAt": "serverTimestamp",
  "lastTelemetryId": "telemetry-doc-id",
  "lastTelemetry": {
    "ax": 0.11,
    "ay": 0.06,
    "az": 9.73,
    "pitch": 0.65,
    "roll": 0.35,
    "magnitud": 9.73,
    "temperature": 38.6,
    "temperatureCalibrated": false,
    "battery": 3.93,
    "rssi": -67,
    "firmwareVersion": "ruminal-wifi-1.0.0",
    "source": "esp32-wifi",
    "receivedAt": "serverTimestamp"
  }
}
```

Subcoleccion de telemetria:

```text
livestock/{deviceId}/telemetry/{telemetryId}
```

Registro de telemetria:

```json
{
  "deviceId": "BOLO-001",
  "animalId": "VACA-001",
  "siniiga": "SIN-0001",
  "ax": 0.11,
  "ay": 0.06,
  "az": 9.73,
  "pitch": 0.65,
  "roll": 0.35,
  "magnitud": 9.73,
  "temperature": 38.6,
  "temperatureCalibrated": false,
  "temperatureCalibrationOffset": null,
  "temperatureSource": "mpu6050_sensor",
  "battery": 3.93,
  "rssi": -67,
  "firmwareVersion": "ruminal-wifi-1.0.0",
  "source": "esp32-wifi",
  "receivedAt": "serverTimestamp"
}
```

Estado de notificaciones:

```text
livestock/{deviceId}/notificationState/postration-email
```

---

## 6. Backend

### 6.1 `src/server.js`

Responsabilidades:

- Cargar `.env` mediante `src/config/env.js`.
- Crear app Express.
- Configurar CORS.
- Configurar Helmet.
- Configurar rate limit.
- Configurar JSON parser.
- Exponer rutas base:
  - `/`
  - `/health`
  - `/ready`
  - `/livestock/*`
- Manejar 404.
- Manejar errores globales.

Endpoints base:

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| GET | `/` | HTML simple con rutas principales. |
| GET | `/health` | Confirma que el proceso esta vivo. |
| GET | `/ready` | Verifica conectividad Firestore. |

### 6.2 `src/config/env.js`

Carga variables desde `.env` sin sobrescribir variables ya existentes en `process.env`.

Esto permite:

- Desarrollo local con `.env`.
- Despliegue en Render usando Environment Variables.
- Mantener secretos fuera del codigo.

### 6.3 `src/firebase.js`

Inicializa Firebase Admin usando `FIREBASE_KEY`.

Exporta:

- `initializeFirebase()`
- `getDb()`
- `getFieldValue()`
- `checkFirestore()`
- `admin`

Notas:

- `getDb()` inicializa Firebase de forma lazy.
- Si falta `FIREBASE_KEY`, cualquier ruta que use Firestore directo falla.
- Algunas funciones, como entrenamiento/simulador, pueden usar API como alternativa cuando no hay `FIREBASE_KEY`.

### 6.4 `src/middleware/apiKey.js`

Middlewares:

- `requireTelemetryApiKey`
- `requireDashboardKey`

Regla:

- Si la variable correspondiente no existe, la ruta no exige token.
- Si existe, compara contra el header esperado.

Headers:

```text
x-api-key
x-dashboard-key
```

### 6.5 `src/utils/validation.js`

Centraliza validaciones:

- `ValidationError`
- `assertObject`
- `toNumber`
- `optionalNumber`
- `normalizeText`
- `validateDeviceId`
- `parseLimit`
- `parseCursor`

Esto evita duplicar validacion en rutas.

---

## 7. Rutas Principales: `src/routes/livestock.js`

Este archivo concentra las rutas del dominio ganadero.

### 7.1 Escritura de telemetria

```http
POST /livestock/telemetry
```

Middleware:

```js
requireTelemetryApiKey
```

Payload minimo:

```json
{
  "deviceId": "BOLO-001",
  "ax": 0.11,
  "ay": 0.06,
  "az": 9.73,
  "pitch": 0.65,
  "roll": 0.35,
  "magnitud": 9.73,
  "temperature": 38.6
}
```

Proceso:

1. Valida payload.
2. Normaliza datos.
3. Crea documento en `livestock/{deviceId}/telemetry`.
4. Actualiza resumen del dispositivo en `livestock/{deviceId}`.
5. Recalcula analisis reciente.
6. Evalua notificaciones preventivas.

Respuesta:

```json
{
  "status": "ok",
  "id": "telemetry-doc-id",
  "deviceId": "BOLO-001",
  "alertNotification": {
    "status": "skipped"
  }
}
```

### 7.2 Dispositivos

```http
GET /livestock/devices?limit=200&cursor=...
```

Lista dispositivos ordenados por `lastSeenAt desc`.

### 7.3 Ultima lectura

```http
GET /livestock/last/:device
```

Obtiene el ultimo registro de telemetria.

### 7.4 Historial

```http
GET /livestock/history/:device?limit=200&cursor=...
```

Devuelve historial paginado.

### 7.5 Analisis

```http
GET /livestock/analysis/:device?limit=100
```

Este endpoint es el centro operativo del sistema.

Proceso:

1. Lee telemetria reciente desde Firestore.
2. Ejecuta analisis por reglas.
3. Ejecuta modelo supervisado con `predictWithModel`.
4. Ejecuta Isolation Forest con `predictAnomaly`.
5. Genera recomendaciones.
6. Devuelve todo al dashboard.

Respuesta parcial:

```json
{
  "deviceId": "BOLO-001",
  "analysisMode": "rules_with_optional_ml",
  "estado": "INACTIVA",
  "alertLevel": "warning",
  "indicators": {},
  "mlPrediction": {
    "status": "ok",
    "enabled": true,
    "estado": "NORMAL",
    "modelType": "decision_tree",
    "confidence": 1
  },
  "anomalyDetection": {
    "status": "ok",
    "enabled": true,
    "estado": "ANOMALIA_DETECTADA",
    "isAnomaly": true,
    "severity": "baja",
    "anomalyScore": 0.4502,
    "message": "Comportamiento atipico detectado. Revisar y etiquetar esta ventana."
  },
  "recommendations": {}
}
```

### 7.6 Estado ML

```http
GET /livestock/ml/status
```

Devuelve estado de:

- Dataset sugerido.
- Validacion.
- Features.
- Modelo supervisado.
- Modelo de anomalias.
- Metricas.

### 7.7 Entrenamiento desde API

```http
POST /livestock/ml/train
```

Proceso:

1. Lee datos desde Firestore o API.
2. Genera pseudo-etiquetas.
3. Valida dataset.
4. Genera features.
5. Entrena modelos supervisados.
6. Entrena Isolation Forest.
7. Escribe:
   - `models/ruminal_model.json`
   - `models/anomaly_model.json`
   - `models/metrics.json`
8. Devuelve `trainingStatus` actualizado.

Body por defecto:

```json
{
  "limitPerDevice": 5000,
  "windowSeconds": 60,
  "minRecordsPerWindow": 20,
  "confidenceThreshold": 0.65
}
```

Respuesta parcial:

```json
{
  "status": "ok",
  "source": "api",
  "durationMs": 14668,
  "steps": [
    { "title": "Leer base de datos y generar etiquetas", "exitCode": 0 },
    { "title": "Validar dataset", "exitCode": 0 },
    { "title": "Generar features de entrenamiento", "exitCode": 0 },
    { "title": "Entrenar modelo", "exitCode": 0 }
  ],
  "trainingStatus": {
    "modelReady": true,
    "anomalyReady": true
  }
}
```

### 7.8 Simulador

```http
POST /livestock/simulator/generate
```

Genera telemetria virtual para un bolo.

Escenarios soportados:

- `normal`
- `inactiva`
- `postracion`
- `anomalia`

Body:

```json
{
  "deviceId": "BOLO-VIRTUAL-001",
  "animalId": "VACA-VIRTUAL-001",
  "scenario": "anomalia",
  "records": 120,
  "intervalSeconds": 5
}
```

Escritura:

- Directa a Firestore si existe `FIREBASE_KEY`.
- Via API si no hay `FIREBASE_KEY` pero existen `SIMULATOR_API_URL` y `SIMULATOR_API_KEY`.

### 7.9 Asistente

```http
POST /livestock/assistant/:device
```

Usa:

- Estado por reglas.
- Prediccion supervisada.
- Deteccion de anomalias.
- Recomendaciones.
- Historial conversacional.

### 7.10 Alertas

```http
POST /livestock/alerts/test/:device
POST /livestock/alerts-demo/:device
```

Actualmente una alerta preventiva puede salir por:

- `POSIBLE_POSTRACION`.
- `ANOMALIA_DETECTADA`.

---

## 8. Servicios Backend

### 8.1 `src/services/analysis.js`

Modulo de reglas preventivas.

Funciones principales:

- Normaliza registros.
- Ordena por timestamp.
- Detecta inmovilidad.
- Detecta postura lateral.
- Calcula temperatura alta/baja.
- Construye ventanas temporales.
- Genera features para ML.

Estados generados:

| Estado | Condicion general |
| --- | --- |
| `NORMAL` | Actividad/postura dentro de umbrales. |
| `INACTIVA` | Inmovilidad mayor al umbral configurado. |
| `POSIBLE_POSTRACION` | Inmovilidad alta + postura lateral anomala. |
| `SIN_DATOS` | No hay registros utilizables. |

Umbrales principales:

```js
inactivePercent: 50
downerImmobilePercent: 70
downerLyingPercent: 50
lyingRollDegrees: 45
feverTemperature: 39.5
hypothermiaTemperature: 37.5
```

La salida incluye:

- `estado`
- `alertLevel`
- `indicators`
- `quality`
- `mlFeatures.summary`
- `mlFeatures.windows`
- `reasons`

### 8.2 `src/services/mlModel.js`

Carga y ejecuta modelos JSON.

Modelos:

- `models/ruminal_model.json`
- `models/anomaly_model.json`

Funciones:

- `loadModel()`
- `loadAnomalyModel()`
- `buildFeatureMap()`
- `predictWithModel()`
- `predictAnomaly()`

`predictWithModel()`:

- Usa Decision Tree o Random Forest exportado.
- Devuelve clase, confianza y probabilidades.

`predictAnomaly()`:

- Usa Isolation Forest exportado.
- Calcula profundidad promedio.
- Calcula anomaly score.
- Devuelve:
  - `ANOMALIA_DETECTADA`
  - `SIN_ANOMALIA`
  - `severity`
  - `anomalyScore`
  - `decisionScore`
  - `threshold`

### 8.3 `src/services/recommendations.js`

Genera recomendaciones preventivas.

Salida:

- `urgency`
- `summary`
- `possibleCauses`
- `suggestedActions`
- `producerNote`
- `veterinarianNote`
- `sources`

Se usa en:

- `/livestock/analysis/:device`
- Asistente conversacional.
- Alertas.

### 8.4 `src/services/assistant.js`

Genera respuesta conversacional.

Providers:

- `local`
- `ollama`
- `local_fallback`

El prompt incluye:

- Estado por reglas.
- Prediccion IA.
- Deteccion de anomalias.
- Indicadores.
- Recomendaciones estructuradas.
- Contexto interno.

### 8.5 `src/services/notifications.js`

Maneja notificaciones SMTP.

Disparadores:

- `POSIBLE_POSTRACION`
- `ANOMALIA_DETECTADA`

Incluye:

- Cooldown.
- Dry run.
- Construccion de asunto.
- Construccion de cuerpo.
- Estado por dispositivo.

### 8.6 `src/services/trainingStatus.js`

Lee archivos generados y devuelve estado para el dashboard.

Archivos revisados:

- `dataset/output/suggested-labels.json`
- `dataset/output/suggested-validation-report.json`
- `dataset/output/suggested-features.json`
- `dataset/output/suggested-features.csv`
- `models/ruminal_model.json`
- `models/anomaly_model.json`
- `models/metrics.json`

### 8.7 `src/services/trainingRunner.js`

Ejecuta el entrenamiento desde el API.

Pipeline:

```text
dataset.js suggest-labels
dataset.js validate
dataset.js features
python ml/train_model.py
```

Controla:

- Un entrenamiento activo a la vez.
- Captura stdout/stderr.
- Duracion por paso.
- Errores visibles al frontend.

### 8.8 `src/services/simulator.js`

Genera telemetria virtual.

Escenarios:

| Escenario | Proposito |
| --- | --- |
| `normal` | Datos dentro de rangos esperados. |
| `inactiva` | Baja actividad sin postura lateral. |
| `postracion` | Inmovilidad y roll lateral elevado. |
| `anomalia` | Patron raro para probar Isolation Forest. |

Complejidad de crear un bolo virtual:

- Backend: media-baja. Ya esta implementado con generacion parametrica.
- Frontend: media-baja. Ya existe panel de simulador.
- Integracion completa: media, porque depende de tener credenciales de escritura o una API con `API_KEY`.

---

## 9. Machine Learning

### 9.1 Dataset

Script principal:

```text
scripts/dataset.js
```

Comandos:

```bash
npm run dataset:sample
npm run dataset:audit
npm run dataset:export
npm run dataset:validate
npm run dataset:features
npm run dataset:suggest-labels
```

Fuentes:

- Firestore directo.
- API.
- Archivo local.

Estados soportados:

- `NORMAL`
- `INACTIVA`
- `POSIBLE_POSTRACION`
- `SIN_ETIQUETA`

### 9.2 Preparacion automatica

```bash
npm run ml:prepare
```

Genera:

```text
dataset/output/suggested-labels.json
dataset/output/suggested-validation-report.json
dataset/output/suggested-features.json
dataset/output/suggested-features.csv
```

### 9.3 Entrenamiento

```bash
npm run ml:train
```

Genera:

```text
models/ruminal_model.json
models/anomaly_model.json
models/metrics.json
```

### 9.4 Modelos supervisados

Archivo:

```text
ml/train_model.py
```

Evalua:

- Decision Tree
- Random Forest
- SVM
- k-NN

Exporta como portable solo:

- Decision Tree
- Random Forest

Motivo:

- Estos modelos se pueden ejecutar en Node.js recorriendo arboles exportados a JSON.

### 9.5 Isolation Forest

Tambien se entrena en `ml/train_model.py`.

Archivo generado:

```text
models/anomaly_model.json
```

Uso:

- Detectar comportamientos no conocidos.
- Marcar ventanas para revision.
- Sugerir etiquetado posterior.
- Activar alerta preventiva secundaria.

Salida en API:

```json
{
  "status": "ok",
  "estado": "ANOMALIA_DETECTADA",
  "isAnomaly": true,
  "severity": "baja",
  "anomalyScore": 0.4502,
  "message": "Comportamiento atipico detectado. Revisar y etiquetar esta ventana."
}
```

---

## 10. Frontend

Ubicacion:

```text
frontend/
```

### 10.1 App principal

Archivo:

```text
frontend/src/App.jsx
```

Responsabilidades:

- Estado global del dashboard.
- Configuracion API.
- Auto refresh.
- Refresco en vivo.
- Navegacion entre modulos.
- Carga de dispositivos.
- Carga de historial.
- Carga de analisis.
- Entrenamiento de modelo.
- Simulacion de bolos.

### 10.2 Navegacion

Modulos actuales:

| Modulo | Funcion |
| --- | --- |
| `Resumen` | Vista general y resumen en vivo. |
| `Analisis` | Estado, IA, anomalias, recomendaciones. |
| `Alertas` | Prueba de notificaciones. |
| `IA` | Entrenamiento, estado del modelo, asistente. |
| `Datos` | Graficas e historial. |
| `Simulador` | Bolo virtual y escenarios. |

### 10.3 Resumen en vivo

Implementado en:

```text
frontend/src/App.jsx
```

Funcion:

- Si `autoRefresh` esta activo y hay dispositivo seleccionado, cada 5 segundos ejecuta:

```js
loadDeviceSnapshot(selectedDeviceId)
```

Intervalo:

```env
VITE_LIVE_REFRESH_MS=5000
```

Esto actualiza:

- Ultima lectura.
- Historial.
- Analisis.
- Prediccion IA.
- Anomalias.
- Graficas.

No usa WebSockets. Es polling de baja complejidad, suficiente para el estado actual.

### 10.4 SweetAlert2

Archivo:

```text
frontend/src/lib/alerts.js
```

Funciones:

- `showLoadingAlert`
- `closeLoadingAlert`
- `showSuccessAlert`
- `showErrorAlert`
- `showInfoToast`

Se usa en:

- Carga de dashboard.
- Cambio de dispositivo.
- Carga de historial.
- Consulta al asistente.
- Prueba de alerta.
- Entrenamiento.
- Simulador.

### 10.5 API client

Archivo:

```text
frontend/src/lib/api.js
```

Metodos:

- `health`
- `ready`
- `devices`
- `lastTelemetry`
- `history`
- `analysis`
- `mlStatus`
- `trainModel`
- `simulateTelemetry`
- `testAlert`
- `assistant`

### 10.6 Componentes relevantes

| Archivo | Funcion |
| --- | --- |
| `DeviceList.jsx` | Lista y busqueda de dispositivos. |
| `MetricCard.jsx` | Tarjetas de indicadores. |
| `AnalysisPanel.jsx` | Estado, ML, anomalias, recomendaciones. |
| `AlertPanel.jsx` | Pruebas de notificacion. |
| `AssistantPanel.jsx` | Chat preventivo. |
| `ModelStatusPanel.jsx` | Estado operativo IA. |
| `TrainingPanel.jsx` | Entrenamiento desde UI. |
| `SimulatorPanel.jsx` | Generacion de bolo virtual. |
| `HistoryTable.jsx` | Tabla de telemetria. |
| `TimeSeriesChart.jsx` | Graficas SVG. |

---

## 11. Dashboard: Detalle de Modulos

### 11.1 Resumen

Muestra:

- Total de dispositivos.
- Dispositivos con RSSI.
- Dispositivos con temperatura.
- Estado del modelo IA.
- Resumen en vivo del dispositivo seleccionado.
- Tarjetas de ultima lectura.
- Graficas principales.

Actualizacion:

- Dashboard general cada 30 segundos.
- Vaca seleccionada cada 5 segundos.

### 11.2 Analisis

Muestra:

- Estado por reglas.
- Nivel de alerta.
- Razones.
- Prediccion IA supervisada.
- Deteccion de anomalias.
- Indicadores:
  - registros analizados
  - lecturas con temperatura
  - persistencia
  - anomalias
- Barras de riesgo.
- Recomendaciones.

### 11.3 Alertas

Permite probar:

- Dry run.
- Forzar prueba.

Alertas posibles:

- Postracion.
- Anomalia detectada.

### 11.4 IA

Incluye:

- `TrainingPanel`
- `ModelStatusPanel`
- `AssistantPanel`

Entrenamiento:

- Lee datos.
- Genera features.
- Entrena modelos.
- Refresca estado.
- Recalcula analisis del dispositivo seleccionado.

### 11.5 Datos

Incluye:

- Graficas de temperatura.
- Graficas de magnitud.
- Graficas de inclinacion lateral.
- Tabla de historial.
- Carga incremental.

### 11.6 Simulador

Permite:

- Definir `deviceId`.
- Definir `animalId`.
- Elegir comportamiento.
- Elegir numero de registros.
- Elegir intervalo.
- Escribir datos simulados.

Uso para probar anomalias:

1. Ir a `Simulador`.
2. Seleccionar `Anomalia no registrada`.
3. Generar datos.
4. Revisar `Analisis`.
5. Verificar `ANOMALIA_DETECTADA`.

---

## 12. Cambios Realizados Durante Esta Etapa

### 12.1 Base inicial

El proyecto inicio como una API REST para:

- Recibir telemetria ESP32.
- Guardar en Firestore.
- Consultar dispositivos.
- Consultar historial.
- Calcular analisis basico.

### 12.2 Dataset experimental

Se agrego:

- `scripts/dataset.js`
- Generacion de dataset local.
- Auditoria de datos registrados.
- Exportacion JSON/CSV.
- Validacion por segmentos.
- Pre-etiquetado automatico.
- Generacion de features.

### 12.3 Analisis enriquecido

Se amplio `analysis.js` para:

- Detectar inmovilidad alrededor de gravedad.
- Mantener compatibilidad con magnitud legacy baja.
- Evaluar postura lateral.
- Evaluar temperatura alta/baja.
- Generar features por ventanas.

### 12.4 Recomendaciones

Se agrego `recommendations.js` con:

- Causas posibles.
- Acciones sugeridas.
- Notas para productor.
- Notas para veterinario.
- Fuentes internas.

### 12.5 Asistente conversacional

Se agrego `assistant.js` con:

- Respuesta local.
- Integracion opcional Ollama.
- Fallback local.
- Contexto de recomendaciones.

### 12.6 Notificaciones

Se agrego `notifications.js` con:

- SMTP.
- Dry run.
- Cooldown.
- Estado por dispositivo.
- Prueba desde UI.

### 12.7 ML supervisado

Se agrego:

- `ml/train_model.py`
- `ml/requirements.txt`
- `models/ruminal_model.json`
- `models/metrics.json`
- `mlModel.js`

El API puede ejecutar el modelo sin Python en runtime.

### 12.8 Panel de entrenamiento

Se agrego:

- `trainingRunner.js`
- `trainingStatus.js`
- `TrainingPanel.jsx`
- Endpoint `/livestock/ml/train`

### 12.9 Redisenio frontend

Se cambio una sola pantalla grande por modulos:

- Resumen
- Analisis
- Alertas
- IA
- Datos
- Simulador

Se agrego:

- Font Awesome.
- SweetAlert2.
- Navegacion por tabs.
- Layout responsive.

### 12.10 Isolation Forest

Se agrego:

- Entrenamiento y exportacion de `anomaly_model.json`.
- Loader Node.js.
- Inferencia en `/livestock/analysis/:device`.
- Visualizacion en Analisis.
- Uso en Alertas.
- Contexto en Asistente.

### 12.11 Resumen en vivo

Se agrego:

- Refresco cada 5 segundos para dispositivo seleccionado.
- Indicadores vivos en Resumen.
- Actualizacion de analisis, graficas y ultima lectura.

### 12.12 Simulador de bolo virtual

Se agrego:

- `simulator.js`
- Endpoint `/livestock/simulator/generate`
- `SimulatorPanel.jsx`
- Escenarios:
  - normal
  - inactiva
  - postracion
  - anomalia

---

## 13. Comandos de Desarrollo

Instalacion:

```bash
npm install
cd frontend
npm install
```

Backend:

```bash
npm start
```

Frontend:

```bash
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

Validacion backend:

```bash
npm run check
npm test
```

Build frontend:

```bash
cd frontend
npm run build
```

Python:

```bash
python -m pip install -r ml/requirements.txt
```

Entrenamiento:

```bash
npm run ml:prepare
npm run ml:train
```

---

## 14. Pruebas Existentes

Carpeta:

```text
test/
```

Pruebas:

- `analysis.test.js`
- `notifications.test.js`
- `recommendations.test.js`
- `routes.test.js`

Cobertura funcional:

- Inmovilidad.
- Postracion.
- Compatibilidad legacy.
- Features ML.
- Temperatura sin calibrar.
- Notificaciones.
- Recomendaciones.
- Health/ready.
- Proteccion con dashboard key.
- Validacion de limits.
- Escritura de telemetria.

Estado actual verificado:

```text
npm run check: OK
npm test: 16 pruebas OK
frontend npm run build: OK
python -m py_compile ml/train_model.py: OK
```

---

## 15. Despliegue

Archivo:

```text
render.yaml
```

Render usa:

```yaml
buildCommand: npm install
startCommand: npm start
healthCheckPath: /health
```

Variables necesarias en produccion:

- `FIREBASE_KEY`
- `API_KEY`
- `DASHBOARD_API_KEY`
- `CORS_ORIGINS`

Variables recomendadas:

- `ML_MODEL_PATH`
- `ANOMALY_MODEL_PATH`
- `NOTIFICATIONS_*`
- `ASSISTANT_PROVIDER`

Importante:

- Render debe tener tambien acceso a los archivos `models/*.json`.
- Si el entrenamiento se ejecuta en Render, Python/scikit-learn deben estar disponibles. En el plan actual de Render Node, revisar soporte de Python antes de depender de entrenamiento en produccion.

---

## 16. Runbook Rapido

### API no responde

```bash
npm start
curl http://localhost:5000/health
```

### Firestore falla

Revisar:

- `FIREBASE_KEY`
- JSON valido
- permisos de cuenta de servicio

### Dashboard no carga datos

Revisar:

- URL base en configuracion del dashboard.
- `DASHBOARD_API_KEY`.
- CORS.
- `/livestock/devices`.

### Entrenamiento falla

Revisar:

- Python instalado.
- `python -m pip install -r ml/requirements.txt`.
- `dataset/output/suggested-features.csv`.
- Fuente de datos:
  - `FIREBASE_KEY`
  - o `DATASET_API_URL`

### Simulador no escribe datos

Revisar:

- Si backend local tiene `FIREBASE_KEY`.
- Si no, configurar:

```env
SIMULATOR_API_URL=https://apiruminal.onrender.com
SIMULATOR_API_KEY=...
```

### Anomalias no aparecen

Revisar:

```text
models/anomaly_model.json
GET /livestock/ml/status
```

Debe devolver:

```json
{
  "anomalyReady": true
}
```

---

## 17. Estado Actual del Sistema

Estado funcional actual:

- Backend operativo.
- Frontend operativo.
- Modelo supervisado activo.
- Modelo Isolation Forest activo.
- Entrenamiento desde UI implementado.
- Simulador implementado.
- Resumen en vivo implementado.
- Alertas preventivas por postracion/anomalia implementadas.

URLs locales esperadas:

```text
API: http://127.0.0.1:5000
Frontend: http://127.0.0.1:5173
```

Modelos actuales generados:

```text
models/ruminal_model.json
models/anomaly_model.json
models/metrics.json
```

---

## 18. Pendientes Tecnicos Recomendados

Estos puntos no bloquean el funcionamiento actual, pero son recomendables para una fase posterior:

1. Separar roles de usuario:
   - productor
   - veterinario
   - administrador

2. Agregar autenticacion real al dashboard:
   - sesiones
   - login
   - permisos

3. Reemplazar polling por tiempo real:
   - WebSocket
   - Server-Sent Events
   - Firestore realtime en frontend si se decide exponer Firebase client

4. Guardar predicciones historicas:
   - `mlPrediction`
   - `anomalyDetection`
   - version del modelo
   - timestamp

5. Agregar flujo de etiquetado visual:
   - seleccionar ventana anomala
   - asignar etiqueta
   - guardar segmento
   - reentrenar

6. Crear jobs de entrenamiento:
   - ejecucion asincrona
   - progreso por polling
   - historial de entrenamientos

7. Versionar modelos:
   - no reemplazar siempre `ruminal_model.json`
   - guardar modelos por fecha
   - rollback

8. Fortalecer pruebas de frontend:
   - Playwright
   - pruebas de componentes

9. Mejorar despliegue ML:
   - confirmar runtime Python en produccion
   - o mover entrenamiento a servicio separado

10. Calibracion de temperatura:
   - registrar offset por dispositivo
   - diferenciar temperatura ambiental/sensor/ruminal real

---

## 19. Lectura Recomendada del Codigo

Para entrar al proyecto rapidamente:

1. `src/server.js`
2. `src/routes/livestock.js`
3. `src/services/analysis.js`
4. `src/services/mlModel.js`
5. `src/services/trainingRunner.js`
6. `src/services/simulator.js`
7. `frontend/src/App.jsx`
8. `frontend/src/components/AnalysisPanel.jsx`
9. `frontend/src/components/TrainingPanel.jsx`
10. `frontend/src/components/SimulatorPanel.jsx`
11. `ml/train_model.py`
12. `scripts/dataset.js`

---

## 20. Conclusion

El sistema se encuentra en una fase funcional avanzada de MVP tecnico. Ya permite recibir datos, analizarlos, entrenar IA, detectar anomalias, simular bolos virtuales y operar desde un dashboard modular.

La parte mas importante para continuar es cerrar el ciclo de etiquetado:

```text
anomalia detectada -> revision humana -> etiqueta -> reentrenamiento -> modelo actualizado
```

Ese ciclo convertiria las anomalias descubiertas por Isolation Forest en nuevas clases o mejores ejemplos para el modelo supervisado.
