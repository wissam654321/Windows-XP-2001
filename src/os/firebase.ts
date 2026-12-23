import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: "AIzaSyAdl3yCrw_pjceVwkauHONCYbTqHfMfOzw",
  authDomain: "windows-xp-online-6a70f.firebaseapp.com",
  projectId: "windows-xp-online-6a70f",
  storageBucket: "windows-xp-online-6a70f.firebasestorage.app",
  messagingSenderId: "103838715079",
  appId: "1:103838715079:web:6e7e1a66e9874f06c582e2",
  measurementId: "G-K971KCM23T",
};

export const STORE_ADMIN_EMAIL = 'doctorcomputer0123@gmail.com';

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);

setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence errors in restricted iframe/private browsing contexts
});

export function translateFirebaseError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Adresse e-mail invalide.';
    case 'auth/user-disabled':
      return 'Ce compte a été désactivé.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'E-mail ou mot de passe incorrect.';
    case 'auth/email-already-in-use':
      return 'Un compte existe déjà avec cette adresse e-mail.';
    case 'auth/weak-password':
      return 'Mot de passe trop court (minimum 6 caractères).';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Patientez quelques instants.';
    case 'auth/popup-closed-by-user':
      return 'Connexion annulée.';
    case 'auth/popup-blocked':
      return 'La fenêtre de connexion a été bloquée par le navigateur. Utilisez l’e-mail et le mot de passe.';
    case 'auth/unauthorized-domain':
      return 'Connexion externe indisponible sur ce domaine. Utilisez l’e-mail et le mot de passe.';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'Ce mode de connexion est actuellement désactivé.';
    case 'permission-denied':
      return 'Action refusée. Vérifiez que vous êtes bien connecté avec votre compte.';
    case 'resource-exhausted':
      return 'Limite quotidienne temporairement atteinte. Réessayez plus tard.';
    case 'unavailable':
      return 'Service momentanément indisponible. Réessayez dans un instant.';
    default:
      return 'Une erreur est survenue. Veuillez réessayer.';
  }
}
