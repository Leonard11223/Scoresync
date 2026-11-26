import admin from 'firebase-admin';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

let adminApp;

function getAdminApp() {
  if (adminApp) return adminApp;

  if (admin.apps.length) {
    adminApp = admin.apps[0];
    return adminApp;
  }

  try {
    const serviceAccount = require('../serviceAccountKey.json');
    adminApp = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  } catch (err) {
    console.error('[Firebase Admin] Failed to initialize:', err.message);
    throw err;
  }

  return adminApp;
}

export function getAdminAuth() {
  return admin.auth(getAdminApp());
}
