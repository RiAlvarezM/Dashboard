/**
 * auth.ts — Firebase Authentication
 */

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updateProfile,
  onAuthStateChanged,
  type User,
} from "firebase/auth";
import { firebaseAuth } from "./firebase";

export interface AuthUser {
  id: string;
  email: string;
  user_metadata?: {
    name?: string;
    role?: string;
  };
}

function mapUser(u: User | null): AuthUser | null {
  if (!u) return null;
  return {
    id: u.uid,
    email: u.email || "",
    user_metadata: {
      name: u.displayName || undefined,
    },
  };
}

export async function signUp(email: string, password: string, name: string) {
  const cred = await createUserWithEmailAndPassword(firebaseAuth, email, password);
  if (name.trim()) {
    await updateProfile(cred.user, { displayName: name.trim() });
  }
  return mapUser(cred.user);
}

export async function signIn(email: string, password: string) {
  const cred = await signInWithEmailAndPassword(firebaseAuth, email, password);
  return mapUser(cred.user);
}

export async function signOut() {
  await fbSignOut(firebaseAuth);
}

export async function getUser(): Promise<AuthUser | null> {
  if (firebaseAuth.currentUser) {
    return mapUser(firebaseAuth.currentUser);
  }
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, (u) => {
      unsubscribe();
      resolve(mapUser(u));
    });
  });
}

export async function getIdToken(): Promise<string | null> {
  const u = firebaseAuth.currentUser;
  if (u) return u.getIdToken();
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, async (user) => {
      unsubscribe();
      if (!user) return resolve(null);
      try {
        resolve(await user.getIdToken());
      } catch {
        resolve(null);
      }
    });
  });
}

export function onAuthStateChange(callback: (user: AuthUser | null) => void) {
  return onAuthStateChanged(firebaseAuth, (u) => {
    callback(mapUser(u));
  });
}
