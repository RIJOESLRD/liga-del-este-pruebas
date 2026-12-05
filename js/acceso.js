// Acceso con cuenta (Firebase) para la página de Jugadores.
// Sin sesión se muestra el formulario para entrar o crear cuenta; con sesión se cargan los
// jugadores desde Firestore (las reglas de Firestore solo dejan leerlos a usuarios con sesión).

import { initializeApp } from './vendor/firebase/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, GoogleAuthProvider, signInWithPopup, signOut, updateProfile
} from './vendor/firebase/firebase-auth.js';
import { getFirestore, doc, getDoc } from './vendor/firebase/firebase-firestore.js';
import { FIREBASE } from './data.js';

const app = initializeApp(FIREBASE);
const auth = getAuth(app);
auth.languageCode = 'es';
const db = getFirestore(app);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MENSAJES = {
  'auth/invalid-credential': 'Correo o contraseña incorrectos.',
  'auth/wrong-password': 'Correo o contraseña incorrectos.',
  'auth/user-not-found': 'No hay ninguna cuenta con ese correo. Puedes crear una.',
  'auth/email-already-in-use': 'Ya existe una cuenta con ese correo. Inicia sesión.',
  'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
  'auth/invalid-email': 'Ese correo no es válido.',
  'auth/missing-password': 'Escribe tu contraseña.',
  'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos y vuelve a probar.',
  'auth/network-request-failed': 'No hay conexión. Revisa tu internet.',
  'auth/popup-blocked': 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes e inténtalo otra vez.',
  'auth/unauthorized-domain': 'Esta dirección no está autorizada en Firebase.',
};
const mensaje = (e) => MENSAJES[e && e.code] || 'No se pudo completar. Inténtalo otra vez.';

const G_ICON = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z"/></svg>';

function pintarAcceso(box) {
  let modo = 'entrar';
  const pinta = () => {
    const crear = modo === 'crear';
    box.innerHTML = `<div class="acc">
      <div class="acc__intro">
        <span class="kicker">ACCESO PARA LA COMUNIDAD</span>
        <h2 class="acc__titulo">${crear ? 'Crea tu cuenta' : 'Entra para ver a los jugadores'}</h2>
        <p>Para proteger a los menores, los perfiles de jugadores solo se ven con una cuenta. Es gratis y toma un minuto.</p>
      </div>
      <div class="acc__card">
        <button type="button" class="acc__google" data-google>${G_ICON}<span>Continuar con Google</span></button>
        <div class="acc__o"><span>o con tu correo</span></div>
        <form class="acc__form" novalidate>
          ${crear ? '<label class="acc__campo"><span>Nombre</span><input name="nombre" autocomplete="name" required placeholder="Tu nombre"></label>' : ''}
          <label class="acc__campo"><span>Correo</span><input name="correo" type="email" autocomplete="email" required placeholder="nombre@correo.com"></label>
          <label class="acc__campo"><span>Contraseña</span><input name="clave" type="password" autocomplete="${crear ? 'new-password' : 'current-password'}" required minlength="6" placeholder="${crear ? 'Mínimo 6 caracteres' : 'Tu contraseña'}"></label>
          <p class="acc__error" role="alert" hidden></p>
          <p class="acc__ok" role="status" hidden></p>
          <button type="submit" class="btn btn--dark btn--plain acc__enviar">${crear ? 'Crear cuenta' : 'Iniciar sesión'}</button>
        </form>
        <div class="acc__links">
          ${crear ? '<button type="button" data-modo="entrar">¿Ya tienes cuenta? Inicia sesión</button>'
            : '<button type="button" data-modo="crear">¿No tienes cuenta? Créala aquí</button><button type="button" data-olvido>Olvidé mi contraseña</button>'}
        </div>
      </div>
    </div>`;
    const form = box.querySelector('form');
    const err = box.querySelector('.acc__error'), ok = box.querySelector('.acc__ok');
    const fallo = (e) => { if (e && e.code === 'auth/popup-closed-by-user') return; ok.hidden = true; err.textContent = mensaje(e); err.hidden = false; };
    box.querySelector('[data-google]').addEventListener('click', () => signInWithPopup(auth, new GoogleAuthProvider()).catch(fallo));
    box.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.modo; pinta(); }));
    const olvido = box.querySelector('[data-olvido]');
    if (olvido) olvido.addEventListener('click', async () => {
      const correo = form.correo.value.trim();
      if (!correo) { fallo({ code: 'auth/invalid-email' }); form.correo.focus(); return; }
      try {
        await sendPasswordResetEmail(auth, correo);
        err.hidden = true; ok.textContent = `Te enviamos un correo a ${correo} para crear una contraseña nueva. Revisa también la carpeta de spam.`; ok.hidden = false;
      } catch (e) { fallo(e); }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      const btn = form.querySelector('.acc__enviar');
      btn.disabled = true;
      try {
        if (crear) {
          if (!form.nombre.value.trim()) { fallo({ code: 'x' }); err.textContent = 'Escribe tu nombre.'; return; }
          const cred = await createUserWithEmailAndPassword(auth, form.correo.value.trim(), form.clave.value);
          await updateProfile(cred.user, { displayName: form.nombre.value.trim() });
        } else {
          await signInWithEmailAndPassword(auth, form.correo.value.trim(), form.clave.value);
        }
      } catch (ex) { fallo(ex); } finally { btn.disabled = false; }
    });
  };
  pinta();
}

/** Muestra el acceso hasta que haya sesión; con sesión llama a alListo() una vez. */
export function exigirSesion(alListo) {
  const acceso = document.getElementById('jg-acceso');
  const contenido = document.getElementById('jg-contenido');
  const barra = document.getElementById('jg-usuario');
  let listo = false;
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      contenido.hidden = true; barra.hidden = true; acceso.hidden = false;
      pintarAcceso(acceso);
      if (listo) location.reload(); // cerró sesión: vaciar lo que estaba en pantalla
      return;
    }
    acceso.hidden = true; acceso.innerHTML = '';
    barra.hidden = false;
    barra.innerHTML = `<span>Conectado como <b>${esc(user.displayName || user.email || 'usuario')}</b></span><button type="button" data-salir>Cerrar sesión</button>`;
    barra.querySelector('[data-salir]').addEventListener('click', () => signOut(auth));
    contenido.hidden = false;
    if (!listo) { listo = true; await alListo(); }
  });
}

/** Lee los jugadores de Firestore: jugadores/lista {partes} + jugadores/parte-N {datos}. */
export async function leerJugadores() {
  const meta = await getDoc(doc(db, 'jugadores', 'lista'));
  if (!meta.exists()) return null;
  const n = meta.data().partes || 1;
  const partes = await Promise.all([...Array(n).keys()].map((i) => getDoc(doc(db, 'jugadores', `parte-${i}`))));
  return JSON.parse(partes.map((p) => (p.exists() ? p.data().datos : '')).join(''));
}
