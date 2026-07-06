const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const request = require('supertest');

const rootDir = path.resolve(__dirname, '..');

function clearAppCache() {
  [
    'src/server.js',
    'src/routes/livestock.js',
    'src/firebase.js',
    'src/middleware/apiKey.js',
    'src/utils/validation.js'
  ].forEach((file) => {
    const modulePath = path.join(rootDir, file);
    delete require.cache[require.resolve(modulePath)];
  });
}

function loadApp(firebaseMock, env = {}) {
  clearAppCache();

  ['API_KEY', 'DASHBOARD_API_KEY', 'FIREBASE_KEY', 'CORS_ORIGINS'].forEach((key) => {
    delete process.env[key];
  });
  Object.assign(process.env, env);

  const firebasePath = path.join(rootDir, 'src/firebase.js');
  require.cache[require.resolve(firebasePath)] = {
    id: firebasePath,
    filename: firebasePath,
    loaded: true,
    exports: firebaseMock
  };

  return require(path.join(rootDir, 'src/server.js'));
}

function createNoopFirebaseMock() {
  return {
    checkFirestore: async () => ({ reachable: true, sampleSize: 0 }),
    getDb: () => {
      throw new Error('Firestore no deberia llamarse en esta prueba');
    },
    getFieldValue: () => ({
      serverTimestamp: () => ({ __type: 'serverTimestamp' })
    })
  };
}

function createWriteFirebaseMock() {
  const calls = [];
  const telemetryRef = { id: 'telemetry-1' };
  const telemetryCollection = {
    doc: () => telemetryRef
  };
  const deviceRef = {
    collection: (name) => {
      assert.equal(name, 'telemetry');
      return telemetryCollection;
    }
  };
  const livestockCollection = {
    doc: (id) => {
      assert.equal(id, 'BOLO-001');
      return deviceRef;
    }
  };
  const db = {
    collection: (name) => {
      assert.equal(name, 'livestock');
      return livestockCollection;
    },
    batch: () => ({
      set: (ref, data, options) => calls.push({ ref, data, options }),
      commit: async () => calls.push({ commit: true })
    })
  };

  return {
    calls,
    mock: {
      checkFirestore: async () => ({ reachable: true, sampleSize: 0 }),
      getDb: () => db,
      getFieldValue: () => ({
        serverTimestamp: () => ({ __type: 'serverTimestamp' })
      })
    }
  };
}

test('health no depende de Firestore', async () => {
  const app = loadApp(createNoopFirebaseMock());
  const response = await request(app).get('/health');

  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
});

test('ready verifica Firestore', async () => {
  const app = loadApp(createNoopFirebaseMock());
  const response = await request(app).get('/ready');

  assert.equal(response.status, 200);
  assert.equal(response.body.firestore.reachable, true);
});

test('rutas de lectura rechazan dashboard key ausente cuando esta configurada', async () => {
  const app = loadApp(createNoopFirebaseMock(), { DASHBOARD_API_KEY: 'dash-secret' });
  const response = await request(app).get('/livestock/devices');

  assert.equal(response.status, 401);
  assert.match(response.body.message, /Dashboard key/);
});

test('limit invalido responde 400 antes de consultar Firestore', async () => {
  const app = loadApp(createNoopFirebaseMock());
  const response = await request(app).get('/livestock/history/BOLO-001?limit=abc');

  assert.equal(response.status, 400);
  assert.match(response.body.message, /limit/);
});

test('telemetria se escribe con batch y resumen enriquecido', async () => {
  const { calls, mock } = createWriteFirebaseMock();
  const app = loadApp(mock, { API_KEY: 'write-secret' });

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
  assert.equal(calls.length, 3);
  assert.equal(calls[1].data.lastTelemetry.rssi, -67);
  assert.equal(calls[1].data.lastTelemetry.firmwareVersion, 'ruminal-wifi-1.0.0');
  assert.equal(calls[1].data.lastTelemetry.source, 'esp32-wifi');
  assert.deepEqual(calls[2], { commit: true });
});
