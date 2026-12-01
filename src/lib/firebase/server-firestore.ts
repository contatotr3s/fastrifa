import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const appName = 'fastrifa-server';

export function getServerFirestore() {
  const existing = getApps().find((app) => app.name === appName);
  if (existing) return getFirestore(existing);

  const projectId = process.env.FIREBASE_SERVER_PROJECT_ID?.trim();
  if (!projectId) throw new Error('Firebase server project is not configured.');

  const json = process.env.FIREBASE_SERVER_CREDENTIALS;
  const useEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  if (useEmulator && process.env.VERCEL_ENV === 'production') {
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
  return getFirestore(initializeApp({ projectId, ...(credential && { credential }) }, appName));
}
