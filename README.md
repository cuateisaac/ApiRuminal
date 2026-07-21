# APIRuminal

APIRuminal recibe telemetria de bolos ruminales con ESP32 y MPU6050, guarda lecturas en PostgreSQL con TimescaleDB y muestra el estado del hato en un dashboard React.

## Modulos

- API Express para telemetria, historial, analisis, alertas, entrenamiento y simulador.
- Dashboard React con resumen, analisis, alertas, asistente, datos, entrenamiento y simulador.
- PostgreSQL con TimescaleDB como almacenamiento local de series de tiempo.
- Modelo supervisado exportado a JSON para prediccion desde Node.js.
- Isolation Forest exportado a JSON para deteccion de comportamiento atipico.
- Asistente conversacional con motor local u Ollama.
- Firmware ESP32 para lectura y envio de sensores.

## Requisitos

- Node.js 20 o superior.
- Docker Desktop.
- Python 3.10 o superior.
- Ollama local cuando `ASSISTANT_PROVIDER=ollama`.

## Variables

Crear `.env` desde `.env.example` y completar las claves de operacion.

```env
PORT=5000
CORS_ORIGINS=http://localhost:5174,https://app.monitorruminal.com
POSTGRES_DB=apiruminal
POSTGRES_USER=apiruminal_user
POSTGRES_PASSWORD=apiruminal_password
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
DATABASE_URL=postgres://apiruminal_user:apiruminal_password@localhost:5432/apiruminal
API_KEY=
DASHBOARD_API_KEY=
ML_MODEL_PATH=models/ruminal_model.json
ANOMALY_MODEL_PATH=models/anomaly_model.json
TRAINING_DATASET_SOURCE=postgres
ASSISTANT_PROVIDER=local
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=Phi_4_mini_instruct_Q4_K_M_vacas
```

`API_KEY` protege escritura desde el dispositivo con `x-api-key`.
`DASHBOARD_API_KEY` protege lectura del dashboard con `x-dashboard-key`.

## Base De Datos

Levantar PostgreSQL con TimescaleDB:

```bash
docker compose up -d
```

El contenedor usa:

- Contenedor: `apiruminal-postgres`
- Base: `apiruminal`
- Usuario: `apiruminal_user`
- Puerto local: `5432`
- Volumen: `apiruminal-postgres-data`

El esquema inicial vive en:

```text
db/init/001_schema.sql
```

## Instalacion

Backend:

```bash
npm install
```

Frontend:

```bash
cd frontend
npm install
```

Python:

```bash
python -m pip install -r ml/requirements.txt
```

## Ejecucion Local

Base de datos:

```bash
docker compose up -d
```

Backend:

```bash
npm run dev
```

Frontend:

```bash
cd frontend
npm run dev
```

Arranque local con dominio configurado:

```powershell
powershell -ExecutionPolicy Bypass -File ".\scripts\start-local-domain.ps1"
```

URLs:

- API: `https://api.monitorruminal.com`
- Dashboard: `https://app.monitorruminal.com`
- Salud del API: `https://api.monitorruminal.com/health`

## Rutas Principales

| Metodo | Ruta | Uso |
| --- | --- | --- |
| GET | `/health` | Estado del servicio |
| GET | `/ready` | Conexion con PostgreSQL |
| POST | `/livestock/telemetry` | Registro de telemetria |
| GET | `/livestock/devices` | Dispositivos registrados |
| GET | `/livestock/last/:device` | Ultima lectura |
| GET | `/livestock/history/:device` | Historial paginado |
| GET | `/livestock/analysis/:device` | Analisis, recomendaciones e IA |
| POST | `/livestock/assistant/:device` | Asistente conversacional |
| GET | `/livestock/ml/status` | Estado de dataset y modelos |
| POST | `/livestock/ml/train` | Entrenamiento desde la base actual |
| POST | `/livestock/simulator/generate` | Datos virtuales |
| POST | `/livestock/alerts/test/:device` | Prueba de notificacion |

## Telemetria

Ruta:

```http
POST https://api.monitorruminal.com/livestock/telemetry
```

Headers:

```http
Content-Type: application/json
x-api-key: API_KEY
```

Payload:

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

## Analisis

El analisis combina reglas preventivas, modelo supervisado e Isolation Forest.

Estados operativos:

- `NORMAL`
- `INACTIVA`
- `POSIBLE_POSTRACION`
- `SIN_DATOS`

La respuesta incluye indicadores de movimiento, postura, temperatura, recomendacion preventiva, prediccion supervisada y deteccion de anomalias.

## Entrenamiento

Preparar dataset desde PostgreSQL:

```bash
npm run ml:prepare
```

Entrenar modelos:

```bash
npm run ml:train
```

Artefactos usados por la API:

```text
models/ruminal_model.json
models/anomaly_model.json
models/metrics.json
```

El dashboard ejecuta el entrenamiento desde el modulo `IA`.

## Simulador

El modulo `Simulador` crea telemetria virtual por dispositivo y animal.

Modos disponibles:

- `normal`
- `inactiva`
- `postracion`
- `ciclo`
- `anomalia`

El modo en vivo agrega un registro por segundo y actualiza el monitoreo con evaluacion de IA.

## Firmware

Archivo:

```text
arduino/ESP32_Ganado_WiFi_MPU6050.ino
```

Configurar WiFi, `API_URL` y `API_KEY` antes de cargarlo al dispositivo.

## Validacion

Backend:

```bash
npm run check
npm test
```

Frontend:

```bash
cd frontend
npm run lint
npm run build
```
