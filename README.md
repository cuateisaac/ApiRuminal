# API de Monitoreo Ruminal Bovino

API REST centrada en ganado para recibir telemetria desde una ESP32 con sensor MPU6050, almacenar datos en Firebase Firestore y generar un analisis inicial de inmovilidad, postura y temperatura.

## Flujo general

```text
ESP32 + MPU6050 -> WiFi/HTTP -> Express API -> Firestore -> Analisis -> Dashboard/alertas
```

## Endpoints

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| GET | `/health` | Verifica que la API este activa. |
| POST | `/livestock/telemetry` | Recibe telemetria desde la ESP32. |
| GET | `/livestock/devices` | Lista dispositivos registrados. |
| GET | `/livestock/last/:device` | Obtiene el ultimo registro de un dispositivo. |
| GET | `/livestock/history/:device?limit=200` | Obtiene historial de telemetria. |
| GET | `/livestock/analysis/:device?limit=100` | Calcula estado del animal con reglas iniciales. |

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
FIREBASE_KEY={"type":"service_account","project_id":"tu-proyecto"}
API_KEY=cambia-este-token
```

`API_KEY` es opcional. Si se configura en el servidor, la ESP32 debe enviar el header `x-api-key` con el mismo valor.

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
- `INACTIVA`: mas de 50% de registros con magnitud inferior a 0.5.
- `POSIBLE_POSTRACION`: mas de 70% de inmovilidad y mas de 50% de registros con inclinacion lateral anomala.

Tambien reporta indicadores de temperatura elevada o baja cuando la muestra contiene mediciones de temperatura.

Esta logica es adecuada para un MVP porque permite explicar de forma transparente la deteccion temprana. En una fase posterior puede sustituirse o complementarse con un modelo de aprendizaje automatico entrenado con datos historicos.
