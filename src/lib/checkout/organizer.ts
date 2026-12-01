import { getAuth } from 'firebase-admin/auth';
import { getServerFirebaseApp } from '@/lib/firebase/server-firestore';

export async function resolveOrganizer(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return null;

  try {
    const identity = await getAuth(getServerFirebaseApp()).verifyIdToken(authorization.slice(7), true);
    if (identity.email === 'leitor.publico@fastrifa.com') return null;
    return {
      uid: identity.uid,
      isMaster: identity.email_verified === true && identity.email === 'dancos3@gmail.com',
    };
  } catch {
    return null;
  }
}
