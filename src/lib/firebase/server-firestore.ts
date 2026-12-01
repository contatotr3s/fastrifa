import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const appName = 'fastrifa-server';

export function getServerFirebaseApp() {
  const existing = getApps().find((app) => app.name === appName);
  if (existing) return existing;

  const projectId = process.env.FIREBASE_SERVER_PROJECT_ID?.trim();
  if (!projectId) throw new Error('Firebase server project is not configured.');

  const json = process.env.FIREBASE_SERVER_CREDENTIALS;
  const useEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  if (
    (useEmulator || process.env.FIREBASE_AUTH_EMULATOR_HOST) &&
    (process.env.VERCEL_ENV === 'production' || (process.env.NODE_ENV === 'production' && Boolean(json)))
  ) {
    throw new Error('Firestore emulator cannot be used in production.');
  }

  let credential;
  if (json) {
    const account = JSON.parse(json);
    if (account.project_id !== projectId) throw new Error('Firebase server project mismatch.');
    credential = cert(account);
  } else if (!useEmulator) {
    credential = applicationDefault();
  }
  return initializeApp({ projectId, ...(credential && { credential }) }, appName);
}

export function getServerFirestore() {
  return getFirestore(getServerFirebaseApp());
}
