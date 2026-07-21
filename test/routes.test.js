const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const request = require('supertest');

const rootDir = path.resolve(__dirname, '..');

function clearAppCache() {
  [
    'src/server.js',
    'src/routes/livestock.js',
    'src/db/postgres.js',
    'src/repositories/livestockRepository.js',
    'src/middleware/apiKey.js',
    'src/utils/validation.js'
  ].forEach((file) => {
    const modulePath = path.join(rootDir, file);
    delete require.cache[require.resolve(modulePath)];
  });
}

function mockModule(file, exports) {
  const modulePath = path.join(rootDir, file);
  require.cache[require.resolve(modulePath)] = {
    id: modulePath,
    filename: modulePath,
    loaded: true,
    exports
  };
}

function loadApp({ databaseMock, repositoryMock }, env = {}) {
  clearAppCache();

  ['API_KEY', 'DASHBOARD_API_KEY', 'CORS_ORIGINS', 'DATABASE_URL'].forEach((key) => {
    delete process.env[key];
  });
  Object.assign(process.env, {
    API_KEY: '',
    DASHBOARD_API_KEY: '',
    CORS_ORIGINS: '',
    DATABASE_URL: ''
  }, env);

  mockModule('src/db/postgres.js', databaseMock);
  mockModule('src/repositories/livestockRepository.js', repositoryMock);

  return require(path.join(rootDir, 'src/server.js'));
}

function createNoopRepository() {
  return {
    insertTelemetry: async () => {
      throw new Error('No debe escribir telemetria');
    },
    listDevices: async () => {
      throw new Error('No debe listar dispositivos');
    },
    getLastTelemetry: async () => null,
    getTelemetryHistory: async () => ({
      status: 'ok',
      total: 0,
      limit: 100,
      nextCursor: null,
      data: []
    }),
    getNotificationState: async () => null,
    saveNotificationState: async () => {}
  };
}

function createDatabaseMock() {
  return {
    checkDatabase: async () => ({ reachable: true, database: 'apiruminal', deviceCount: 0 })
  };
}

function createWriteRepositoryMock() {
  const calls = [];
  let savedRecord = null;

  return {
    calls,
    repository: {
      insertTelemetry: async (data) => {
        calls.push({ insertTelemetry: data });
        savedRecord = {
          id: 'telemetry-1',
          ...data,
          receivedAt: data.receivedAt.toISOString()
        };
        return savedRecord;
      },
      listDevices: async () => ({
        status: 'ok',
        total: 0,
        limit: 200,
        nextCursor: null,
        data: []
      }),
      getLastTelemetry: async () => savedRecord,
      getTelemetryHistory: async ({ limit }) => ({
        status: 'ok',
        total: savedRecord ? 1 : 0,
        limit,
        nextCursor: null,
        data: savedRecord ? [savedRecord] : []
      }),
      getNotificationState: async () => null,
      saveNotificationState: async () => {}
    }
  };
}

test('health responde sin consultar base de datos', async () => {
  const app = loadApp({
    databaseMock: createDatabaseMock(),
    repositoryMock: createNoopRepository()
  });
  const response = await request(app).get('/health');

  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
});

test('ready verifica PostgreSQL', async () => {
  const app = loadApp({
    databaseMock: createDatabaseMock(),
    repositoryMock: createNoopRepository()
  });
  const response = await request(app).get('/ready');

  assert.equal(response.status, 200);
  assert.equal(response.body.database.reachable, true);
  assert.equal(response.body.database.database, 'apiruminal');
});

test('rutas de lectura rechazan dashboard key ausente cuando esta configurada', async () => {
  const app = loadApp({
    databaseMock: createDatabaseMock(),
    repositoryMock: createNoopRepository()
  }, { DASHBOARD_API_KEY: 'dash-secret' });
  const response = await request(app).get('/livestock/devices');

  assert.equal(response.status, 401);
  assert.match(response.body.message, /Dashboard key/);
});

test('limit invalido responde 400 antes de consultar repositorio', async () => {
  const app = loadApp({
    databaseMock: createDatabaseMock(),
    repositoryMock: createNoopRepository()
  });
  const response = await request(app).get('/livestock/history/BOLO-001?limit=abc');

  assert.equal(response.status, 400);
  assert.match(response.body.message, /limit/);
});

test('telemetria se escribe y conserva resumen enriquecido', async () => {
  const { calls, repository } = createWriteRepositoryMock();
  const app = loadApp({
    databaseMock: createDatabaseMock(),
    repositoryMock: repository
  }, { API_KEY: 'write-secret' });

  const response = await request(app)
    .post('/livestock/telemetry')
    .set('x-api-key', 'write-secret')
    .send({
      deviceId: 'BOLO-001',
      animalId: 'VACA-001',
      siniiga: 'SIN-0001',
      ax: 0.11,
      ay: 0.06,
      az: 9.73,
      pitch: 0.65,
      roll: 0.35,
      magnitud: 9.73,
      temperature: 38.6,
      battery: 3.93,
      rssi: -67,
      firmwareVersion: 'ruminal-wifi-1.0.0',
      source: 'esp32-wifi'
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.id, 'telemetry-1');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].insertTelemetry.rssi, -67);
  assert.equal(calls[0].insertTelemetry.firmwareVersion, 'ruminal-wifi-1.0.0');
  assert.equal(calls[0].insertTelemetry.source, 'esp32-wifi');
});
