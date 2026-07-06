# APIRuminal Frontend

Dashboard React para consumir APIRuminal y visualizar monitoreo ruminal bovino en tiempo casi real.

## Ejecucion

```bash
npm install
npm run dev
```

Configura la URL de la API con `.env`:

```bash
VITE_API_BASE_URL=https://apiruminal.onrender.com
VITE_DEFAULT_HISTORY_LIMIT=120
```

El panel tambien permite cambiar la URL desde la interfaz y la guarda en `localStorage`.
Si la API define `DASHBOARD_API_KEY`, escribe ese token en la configuracion del panel; el frontend lo envia como `x-dashboard-key`.

## Vistas principales

- Salud del servicio `/health`.
- Inventario de dispositivos `/livestock/devices`.
- Ultima lectura `/livestock/last/:device`.
- Historial de telemetria `/livestock/history/:device`.
- Analisis de riesgo `/livestock/analysis/:device`.

Nota: no pongas la `API_KEY` de escritura de la ESP32 en una build publica. Para lecturas usa `DASHBOARD_API_KEY` o, en produccion, un backend-for-frontend con sesiones de usuario.
