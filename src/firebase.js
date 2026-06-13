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

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(parseServiceAccount())
  });
}

const db = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

module.exports = { db, FieldValue };
