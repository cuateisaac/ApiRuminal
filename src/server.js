const express = require('express');
const cors = require('cors');
const livestockRoutes = require('./routes/livestock');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '256kb' }));

app.get('/', (req, res) => {
  res.type('html').send(`
    <h2>API de Monitoreo Ruminal Bovino</h2>
    <ul>
      <li>GET /health</li>
      <li>POST /livestock/telemetry</li>
      <li>GET /livestock/devices</li>
      <li>GET /livestock/last/:device</li>
      <li>GET /livestock/history/:device?limit=200</li>
      <li>GET /livestock/analysis/:device?limit=100</li>
    </ul>
  `);
});

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'livestock-ruminal-api',
    timestamp: new Date().toISOString()
  });
});

app.use('/livestock', livestockRoutes);

app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    message: 'Ruta no encontrada'
  });
});

app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({
    status: 'error',
    message: 'Error interno del servidor'
  });
});

app.listen(PORT, () => {
  console.log(`API de monitoreo ruminal escuchando en puerto ${PORT}`);
});
