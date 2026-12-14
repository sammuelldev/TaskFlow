import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signOut, signInWithEmailAndPassword,
  createUserWithEmailAndPassword } from 'https://www.gstatic.com/firebasejs/12.11.0/firebase-auth.js';
import { firebaseConfig } from './config.js';

if (!firebaseConfig.apiKey) throw new Error('Preencha firebaseConfig em frontend/scripts/config.js.');
export const auth = getAuth(initializeApp(firebaseConfig));
export const sessaoPronta = auth.authStateReady();
export const observar = callback => onAuthStateChanged(auth, callback);
export const sair = () => signOut(auth);
export const entrar = (email, senha) => signInWithEmailAndPassword(auth, email, senha);
export const cadastrar = (email, senha) => createUserWithEmailAndPassword(auth, email, senha);
