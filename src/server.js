require('./config/env').loadEnvFile();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { checkDatabase } = require('./db/postgres');
const livestockRoutes = require('./routes/livestock');

const app = express();
const PORT = process.env.PORT || 5000;

function readAllowedOrigins() {
  return String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function buildCorsOptions() {
  const allowedOrigins = readAllowedOrigins();

  if (!allowedOrigins.length) {
    return { origin: true };
  }

  return {
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error('Origen no permitido por CORS'));
    }
  };
}

function readPositiveInteger(value, fallback) {
  const number = Number(value);

  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function readBoolean(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase());
}

app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors(buildCorsOptions()));

if (readBoolean(process.env.RATE_LIMIT_ENABLED) && !readBoolean(process.env.RATE_LIMIT_DISABLED)) {
  app.use(rateLimit({
    windowMs: readPositiveInteger(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    max: readPositiveInteger(process.env.RATE_LIMIT_MAX, 300),
    standardHeaders: true,
    legacyHeaders: false
  }));
}

app.use(express.json({ limit: '256kb' }));

app.get('/', (req, res) => {
  res.type('html').send(`
    <h2>API de Monitoreo Ruminal Bovino</h2>
    <ul>
      <li>GET /health</li>
      <li>GET /ready</li>
      <li>POST /livestock/telemetry</li>
      <li>GET /livestock/devices?limit=200&cursor=...</li>
      <li>GET /livestock/last/:device</li>
      <li>GET /livestock/history/:device?limit=200&cursor=...</li>
      <li>GET /livestock/analysis/:device?limit=100</li>
      <li>GET /livestock/ml/status</li>
      <li>POST /livestock/ml/train</li>
      <li>POST /livestock/simulator/generate</li>
      <li>POST /livestock/assistant/:device</li>
      <li>POST /livestock/alerts/test/:device</li>
      <li>POST /livestock/alerts-demo/:device</li>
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

app.get('/ready', async (req, res) => {
  try {
    const database = await checkDatabase();

    return res.json({
      status: 'ok',
      service: 'livestock-ruminal-api',
      database,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    return res.status(503).json({
      status: 'error',
      service: 'livestock-ruminal-api',
      database: {
        reachable: false
      },
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

app.use('/livestock', livestockRoutes);

app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    message: 'Ruta no encontrada'
  });
});

app.use((error, req, res, next) => {
  if (error.message === 'Origen no permitido por CORS') {
    return res.status(403).json({
      status: 'error',
      message: error.message
    });
  }

  console.error(error);

  return res.status(500).json({
    status: 'error',
    message: 'Error interno del servidor'
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`API de monitoreo ruminal escuchando en puerto ${PORT}`);
  });
}

module.exports = app;
