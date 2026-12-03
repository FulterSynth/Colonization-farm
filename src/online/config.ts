/**
 * Firebase web config of the "kovel-game" project.
 *
 * These values are not secrets: every Firebase web app ships them to the browser. What keeps
 * players' data safe is the Realtime Database rules (database.rules.json) and Firebase Auth.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyDrQeerlWPJ0d_gZ3acvW54FQmihdAQqK4',
  authDomain: 'kovel-game.firebaseapp.com',
  databaseURL: 'https://kovel-game-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'kovel-game',
  storageBucket: 'kovel-game.firebasestorage.app',
  messagingSenderId: '1028978690479',
  appId: '1:1028978690479:web:c37e96a9b07175d325c75a',
  measurementId: 'G-5LQ72T83R8',
};

/** Set VITE_FIREBASE_EMULATOR=1 to talk to the local Firebase emulators instead */
export const useFirebaseEmulator =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_FIREBASE_EMULATOR === '1';
