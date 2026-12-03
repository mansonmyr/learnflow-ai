/**
 * Authentication operations. UI components call these functions rather than
 * the Firebase SDK directly so error mapping lives in one place.
 */
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import type { Auth, AuthError, User } from 'firebase/auth';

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
      return 'The Google sign-in popup was blocked. Redirecting to Google instead…';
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

/**
 * Google sign-in. Uses the popup flow first (best UX in normal desktop
 * browsers), and when the popup is blocked — as happens on iPad Safari and
 * embedded browsers — falls back to the full-page redirect flow.
 */
export async function signInWithGoogle(): Promise<void> {
  const { auth } = getFirebaseServices();
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
  } catch (error) {
    const code = (error as AuthError)?.code ?? '';
    if (code === 'auth/popup-blocked' || code === 'auth/popup-failed-to-open' || code === 'auth/cancelled-popup-request') {
      // Full-page redirect; the result is consumed on return by
      // completeGoogleRedirectIfPending() at mount.
      await signInWithRedirect(auth, provider);
      return;
    }
    throw error;
  }
}

/**
 * Consume a pending Google redirect result after the browser returns from
 * accounts.google.com. Call once when the sign-in page mounts. Returns the
 * signed-in user if the redirect completed, otherwise null.
 */
export async function completeGoogleRedirectIfPending(): Promise<User | null> {
  const { auth } = getFirebaseServices();
  try {
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch (error) {
    const code = (error as AuthError)?.code ?? '';
    // No pending redirect is the normal case on a fresh visit.
    if (code === 'auth/no-auth-event') return null;
    throw error;
  }
}

/** Wait for the auth state to settle after a redirect (used in tests). */
export function waitForAuthState(auth: Auth, timeoutMs = 5000): Promise<User | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      unsubscribe();
      resolve(auth.currentUser);
    }, timeoutMs);
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        clearTimeout(timer);
        unsubscribe();
        resolve(user);
      }
    });
  });
}
