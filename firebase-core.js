// ==========================================
// MÓDULO CENTRAL DE FIREBASE, CACHÉ Y ENRUTAMIENTO
// ==========================================

const OWNER_UID = '9ZBIUfBl1VX6ubsQA6m0wcCu68u2';

const firebaseConfig = {
  apiKey: "AIzaSyCeemA2DDXDg-wp2BWfnErEAtrOmjiZq8w",
  authDomain: "taxigo-ojeda.firebaseapp.com",
  databaseURL: "https://taxigo-ojeda-default-rtdb.firebaseio.com",
  projectId: "taxigo-ojeda",
  storageBucket: "taxigo-ojeda.firebasestorage.app",
  messagingSenderId: "555461919124",
  appId: "1:555461919124:web:74b9bfbc580e869895cf81"
};

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

const auth = firebase.auth();
const db = firebase.database();

function esCuentaDueno(uid, perfil) {
  return uid === OWNER_UID || (perfil && perfil.role === 'owner');
}

// Redirección estricta según rol y UID real
function redirigirPorRol(uid, perfil) {
  const paginaActual = window.location.pathname.split('/').pop() || 'index.html';

  if (esCuentaDueno(uid, perfil)) {
    if (paginaActual !== 'dueno.html') window.location.replace('dueno.html');
    return;
  }

  if (!perfil || perfil.blocked) {
    auth.signOut();
    if (paginaActual !== 'index.html') window.location.replace('index.html');
    return;
  }

  const destino = perfil.role === 'driver' ? 'conductor.html' : 'pasajero.html';
  if (paginaActual !== destino) {
    window.location.replace(destino);
  }
}

// Guardián de sesión para páginas internas (pasajero.html, conductor.html, dueno.html)
function protegerPantalla(rolRequerido, alEstarListo) {
  auth.onAuthStateChanged(async (user) => {
    if (!user) {
      window.location.replace('index.html');
      return;
    }

    const snap = await db.ref('users/' + user.uid).once('value');
    const perfil = snap.val();

    // Validación para el panel de dueño
    if (rolRequerido === 'owner') {
      if (!esCuentaDueno(user.uid, perfil)) {
        await auth.signOut();
        window.location.replace('index.html');
        return;
      }
      alEstarListo(user, { id: user.uid, role: 'owner', name: (perfil && perfil.name) || 'Administrador TaxiGo' });
      return;
    }

    // Si el dueño entra por error a otra pantalla, lo manda a su panel
    if (esCuentaDueno(user.uid, perfil)) {
      window.location.replace('dueno.html');
      return;
    }

    if (!perfil || perfil.blocked || perfil.role !== rolRequerido) {
      redirigirPorRol(user.uid, perfil);
      return;
    }

    alEstarListo(user, { id: user.uid, ...perfil });
  });
}

// Cargar configuración de tarifas con caché local
async function cargarTarifasConfig() {
  const cache = JSON.parse(localStorage.getItem('taxigo_tariffs_cache') || 'null');
  const ahora = Date.now();

  if (cache && (ahora - cache.timestamp < 10 * 60 * 1000)) {
    return cache.data;
  }

  try {
    const snap = await db.ref('config/tariffs').once('value');
    const data = snap.val();
    if (data) {
      localStorage.setItem('taxigo_tariffs_cache', JSON.stringify({ data, timestamp: ahora }));
      return data;
    }
  } catch (e) {
    console.warn('Usando tarifas base locales');
  }

  return cache ? cache.data : null;
}

// Cerrar sesión limpio desde cualquier pantalla
async function cerrarSesionTaxiGo() {
  localStorage.removeItem('taxigo_tariffs_cache');
  await auth.signOut();
  window.location.replace('index.html');
}
