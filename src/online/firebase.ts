/**
 * Lazily loads Firebase (auth + realtime database) so the game's first paint does not wait for it.
 */
import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Database } from 'firebase/database';
import { firebaseConfig, useFirebaseEmulator } from './config';

export interface FirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
}

let loading: Promise<FirebaseHandles> | null = null;

export function getFirebase(): Promise<FirebaseHandles> {
  if (!loading) {
    loading = (async () => {
      const [{ initializeApp }, authMod, dbMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/database'),
      ]);
      const app = initializeApp(firebaseConfig);
      const auth = authMod.getAuth(app);
      const db = dbMod.getDatabase(app);
      if (useFirebaseEmulator) {
        authMod.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
        dbMod.connectDatabaseEmulator(db, '127.0.0.1', 9000);
      }
      return { app, auth, db };
    })().catch((err) => {
      loading = null;
      throw err;
    });
  }
  return loading;
}

/** Rejects with code 'firebase-unavailable' when a call takes longer than `ms` */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'firebase-unavailable' })), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** Google Analytics (only where the browser supports it; never blocks the game) */
let analyticsReady: Promise<((name: string, params?: Record<string, unknown>) => void) | null> | null = null;

function getAnalyticsLogger() {
  if (!analyticsReady) {
    analyticsReady = (async () => {
      if (useFirebaseEmulator) return null;
      try {
        const [{ app }, an] = await Promise.all([getFirebase(), import('firebase/analytics')]);
        if (!(await an.isSupported())) return null;
        const analytics = an.getAnalytics(app);
        return (name: string, params?: Record<string, unknown>) => an.logEvent(analytics, name, params);
      } catch {
        return null;
      }
    })();
  }
  return analyticsReady;
}

export function trackEvent(name: string, params?: Record<string, unknown>): void {
  void getAnalyticsLogger().then((log) => log?.(name, params));
}
