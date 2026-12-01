/**
 * Authentication operations. UI components call these functions rather than
 * the Firebase SDK directly so error mapping lives in one place.
 */
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import type { AuthError } from 'firebase/auth';

import { getFirebaseServices } from '../lib/firebase';

/** Human-readable message for auth errors the learner can act on. */
export function describeAuthError(error: unknown): string {
  const code = (error as AuthError)?.code ?? '';
  switch (code) {
    case 'auth/invalid-email':
      return 'That email address does not look valid.';
    case 'auth/missing-password':
      return 'Please enter a password.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled.';
    case 'auth/popup-blocked':
      return 'The Google sign-in popup was blocked. Allow popups and try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled. Contact the app owner.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    case 'auth/unauthorized-domain':
      return 'This app domain is not authorised in Firebase. Add it in the console.';
    default:
      return 'Sign-in failed. Please try again.';
  }
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string,
): Promise<void> {
  const { auth } = getFirebaseServices();
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName.trim()) {
    await updateProfile(credential.user, { displayName: displayName.trim() });
  }
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  const { auth } = getFirebaseServices();
  await signInWithEmailAndPassword(auth, email, password);
}

export async function signInWithGoogle(): Promise<void> {
  const { auth } = getFirebaseServices();
  const provider = new GoogleAuthProvider();
  await signInWithPopup(auth, provider);
}
