// Everything that needs Firebase. It loads after the first screen is up.
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth } from '../../firebase-config';

export { firestoreBackend as backend } from './firestore-backend';

export interface Account {
  uid: string;
  email: string;
}

export const watchAccount = (next: (account: Account | null) => void) =>
  onAuthStateChanged(auth, (user) => next(user && { uid: user.uid, email: user.email ?? '' }));

export const signIn = (email: string, password: string) => signInWithEmailAndPassword(auth, email, password);
export const signUp = (email: string, password: string) => createUserWithEmailAndPassword(auth, email, password);
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);
export const signOut = () => firebaseSignOut(auth);
