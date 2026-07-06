const admin = require('firebase-admin');

function parseServiceAccount() {
  const rawKey = process.env.FIREBASE_KEY;

  if (!rawKey) {
    throw new Error('Falta la variable de entorno FIREBASE_KEY');
  }

  try {
    return JSON.parse(rawKey);
  } catch (error) {
    throw new Error(`FIREBASE_KEY no contiene JSON valido: ${error.message}`);
  }
}

function initializeFirebase() {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(parseServiceAccount())
    });
  }

  return admin.app();
}

function getDb() {
  initializeFirebase();
  return admin.firestore();
}

function getFieldValue() {
  return admin.firestore.FieldValue;
}

async function checkFirestore() {
  const snapshot = await getDb().collection('livestock').limit(1).get();

  return {
    reachable: true,
    sampleSize: snapshot.size
  };
}

module.exports = {
  admin,
  checkFirestore,
  getDb,
  getFieldValue,
  initializeFirebase
};
