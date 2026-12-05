// firebase-core.js · Núcleo Firebase y utilidades compartidas para TaxiGo

const TAXIGO_FB_CONFIG_KEY = 'taxigo_firebase_config_v1';
const TAXIGO_STATE_KEY = 'taxigo_local_state_v1';
const TAXIGO_ACTIVE_UID_KEY = 'taxigo_active_user_id_v1';

// Coloca aquí tus credenciales reales de Firebase si aún no están guardadas en el navegador
const DEFAULT_FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  databaseURL: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

function getSavedFirebaseConfig() {
  try {
    const raw = localStorage.getItem(TAXIGO_FB_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.apiKey) return parsed;
    }
  } catch (_) {}
  return DEFAULT_FIREBASE_CONFIG;
}

function saveFirebaseConfig(cfg) {
  try {
    localStorage.setItem(TAXIGO_FB_CONFIG_KEY, JSON.stringify(cfg));
  } catch (_) {}
}

const activeFbConfig = getSavedFirebaseConfig();

let app = null;
let auth = null;
let rtdb = null;

if (typeof firebase !== 'undefined') {
  try {
    if (!firebase.apps.length) {
      if (activeFbConfig.apiKey && activeFbConfig.projectId) {
        app = firebase.initializeApp(activeFbConfig);
      } else {
        app = firebase.initializeApp({
          apiKey: "AIzaSyDemoKeyTaxiGoNotConfigured",
          authDomain: "taxigo-demo.firebaseapp.com",
          databaseURL: "https://taxigo-demo-default-rtdb.firebaseio.com",
          projectId: "taxigo-demo"
        });
      }
    } else {
      app = firebase.app();
    }
    if (typeof firebase.auth === 'function') {
      auth = firebase.auth();
    }
    if (typeof firebase.database === 'function' && activeFbConfig.databaseURL) {
      rtdb = firebase.database();
    }
  } catch (err) {
    console.warn('Error inicializando Firebase:', err);
  }
}

window.appState = window.appState || {
  activeUserId: null,
  users: [],
  trips: [],
  commissionPct: 10,
  ownerPayment: { bank: '', phone: '', ci: '' },
  appMeta: { terms: '', supportWhatsapp: '' },
  viewModeOverride: null
};

function saveLocalOnly() {
  try {
    localStorage.setItem(TAXIGO_STATE_KEY, JSON.stringify(window.appState));
    if (window.appState.activeUserId) {
      localStorage.setItem(TAXIGO_ACTIVE_UID_KEY, String(window.appState.activeUserId));
    }
  } catch (_) {}
}

function loadLocalSession() {
  try {
    const raw = localStorage.getItem(TAXIGO_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      window.appState = Object.assign({}, window.appState, parsed);
    }
  } catch (_) {}

  if (!Array.isArray(window.appState.users)) {
    window.appState.users = [];
  }
  if (!Array.isArray(window.appState.trips)) {
    window.appState.trips = [];
  }

  if (!window.appState.activeUserId) {
    try {
      const savedUid = localStorage.getItem(TAXIGO_ACTIVE_UID_KEY);
      if (savedUid) window.appState.activeUserId = savedUid;
    } catch (_) {}
  }

  // Si hay usuario en Firebase Auth, priorizar su UID o correo para encontrar su registro real
  if (auth && auth.currentUser) {
    const cu = auth.currentUser;
    const byUid = window.appState.users.find(u => u.id === cu.uid || u.uid === cu.uid);
    const byEmail = cu.email
      ? window.appState.users.find(u => u.email && u.email.toLowerCase() === cu.email.toLowerCase())
      : null;
    const matched = byUid || byEmail;
    if (matched) {
      window.appState.activeUserId = matched.id;
    } else if (!window.appState.activeUserId) {
      window.appState.activeUserId = cu.uid;
    }
  }

  // Si aún no hay activeUserId pero existe un usuario dueño o algún usuario guardado, tomarlo sin crear uno falso encima
  if (!window.appState.activeUserId && window.appState.users.length > 0) {
    const ownerUser = window.appState.users.find(u => u.role === 'owner' || u.isOwner === true);
    window.appState.activeUserId = (ownerUser || window.appState.users[0]).id;
  }

  saveLocalOnly();
}

function resolveUserForCurrentAuth(user) {
  if (!Array.isArray(window.appState.users)) window.appState.users = [];
  if (!user) return getActiveUser();

  const byId = window.appState.users.find(u => u.id === user.uid || u.uid === user.uid);
  if (byId) {
    window.appState.activeUserId = byId.id;
    saveLocalOnly();
    return byId;
  }

  if (user.email) {
    const byEmail = window.appState.users.find(
      u => u.email && String(u.email).toLowerCase() === String(user.email).toLowerCase()
    );
    if (byEmail) {
      window.appState.activeUserId = byEmail.id;
      saveLocalOnly();
      return byEmail;
    }
  }

  // Si no estaba en la lista cargada aún, crear entrada conservando lo demás
  const newEntry = {
    id: user.uid,
    uid: user.uid,
    name: user.displayName || (user.email ? user.email.split('@')[0] : 'Usuario'),
    email: user.email || '',
    phone: user.phoneNumber || '',
    role: 'passenger',
    approved: true,
    blocked: false,
    online: true,
    rating: 5.0,
    tripsCount: 0,
    earnedUsd: 0,
    debtUsd: 0
  };
  window.appState.users.push(newEntry);
  window.appState.activeUserId = newEntry.id;
  saveLocalOnly();
  return newEntry;
}

function getActiveUser() {
  const users = Array.isArray(window.appState.users) ? window.appState.users : [];
  if (!users.length) return null;

  const uid = window.appState.activeUserId;
  if (uid) {
    const direct = users.find(u => u.id === uid || u.uid === uid);
    if (direct) return direct;
  }

  if (auth && auth.currentUser) {
    const cu = auth.currentUser;
    const byAuth = users.find(
      u => u.id === cu.uid || u.uid === cu.uid ||
      (u.email && cu.email && u.email.toLowerCase() === cu.email.toLowerCase())
    );
    if (byAuth) return byAuth;
  }

  const owner = users.find(u => u.role === 'owner' || u.isOwner === true);
  return owner || users[0] || null;
}

function getDriverActiveVehicle(user) {
  if (!user) return { type: 'Moto', model: '', plate: '' };
  return {
    type: user.vehicleType || 'Moto',
    model: user.vehicleModel || '',
    plate: user.plate || ''
  };
}

function normalizePath(path) {
  return String(path || '').replace(/^\/+|\/+$/g, '');
}

async function cloudGet(path) {
  const clean = normalizePath(path);
  if (rtdb) {
    try {
      const snap = await rtdb.ref(clean).once('value');
      return snap.val();
    } catch (e) {
      console.warn('cloudGet error:', e);
    }
  }
  const parts = clean.split('/');
  let cur = window.appState;
  for (const p of parts) {
    if (!cur || typeof cur !== 'object') return null;
    cur = cur[p];
  }
  return cur ?? null;
}

async function cloudPut(path, value) {
  const clean = normalizePath(path);
  if (rtdb) {
    try {
      await rtdb.ref(clean).set(value);
    } catch (e) {
      console.warn('cloudPut error:', e);
    }
  }
  const parts = clean.split('/');
  if (parts[0] === 'trips' && parts.length === 2 && value && value.id) {
    window.appState.trips = Array.isArray(window.appState.trips) ? window.appState.trips : [];
    const idx = window.appState.trips.findIndex(t => t.id === value.id);
    if (idx >= 0) window.appState.trips[idx] = value;
    else window.appState.trips.unshift(value);
    saveLocalOnly();
  } else if (parts[0] === 'users' && parts.length === 2 && value) {
    const uid = parts[1];
    window.appState.users = Array.isArray(window.appState.users) ? window.appState.users : [];
    const item = Object.assign({ id: uid }, value);
    const idx = window.appState.users.findIndex(u => u.id === uid);
    if (idx >= 0) window.appState.users[idx] = Object.assign({}, window.appState.users[idx], item);
    else window.appState.users.push(item);
    saveLocalOnly();
  }
}

async function cloudPatch(path, patchObj) {
  const clean = normalizePath(path);
  if (rtdb) {
    try {
      await rtdb.ref(clean).update(patchObj);
    } catch (e) {
      console.warn('cloudPatch error:', e);
    }
  }
  const parts = clean.split('/');
  if (parts[0] === 'users' && parts.length === 2) {
    const uid = parts[1];
    const u = (window.appState.users || []).find(item => item.id === uid || item.uid === uid);
    if (u) Object.assign(u, patchObj);
  } else if (parts[0] === 'trips' && parts.length === 2) {
    const tid = parts[1];
    const t = (window.appState.trips || []).find(item => item.id === tid);
    if (t) Object.assign(t, patchObj);
  } else if (parts[0] === 'trips' && parts.length === 4 && parts[2] === 'chat') {
    const tid = parts[1];
    const mid = parts[3];
    const t = (window.appState.trips || []).find(item => item.id === tid);
    if (t && t.chat && t.chat[mid]) Object.assign(t.chat[mid], patchObj);
  }
  saveLocalOnly();
}

async function syncFromCloud(onDone) {
  if (rtdb) {
    try {
      const [usersSnap, tripsSnap, cfgSnap] = await Promise.all([
        rtdb.ref('users').once('value'),
        rtdb.ref('trips').once('value'),
        rtdb.ref('config').once('value')
      ]);

      const localUsers = Array.isArray(window.appState.users) ? window.appState.users : [];
      const usersVal = usersSnap.val();
      if (usersVal && typeof usersVal === 'object') {
        const cloudList = Object.keys(usersVal).map(k => Object.assign({ id: k }, usersVal[k]));
        // Combinar usuarios de la nube con usuarios locales existentes sin perder ninguno
        const merged = [...cloudList];
        for (const lu of localUsers) {
          if (!merged.some(cu => cu.id === lu.id || (cu.email && lu.email && cu.email.toLowerCase() === lu.email.toLowerCase()))) {
            merged.push(lu);
          }
        }
        window.appState.users = merged;
      }

      const tripsVal = tripsSnap.val();
      if (tripsVal && typeof tripsVal === 'object') {
        window.appState.trips = Object.keys(tripsVal)
          .map(k => Object.assign({ id: k }, tripsVal[k]))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      }

      const cfgVal = cfgSnap.val();
      if (cfgVal && typeof cfgVal === 'object') {
        if (typeof cfgVal.commissionPct === 'number') window.appState.commissionPct = cfgVal.commissionPct;
        if (cfgVal.ownerPayment) window.appState.ownerPayment = cfgVal.ownerPayment;
        if (cfgVal.appMeta) window.appState.appMeta = cfgVal.appMeta;
      }
      saveLocalOnly();
    } catch (e) {
      console.warn('syncFromCloud error:', e);
    }
  }
  if (typeof onDone === 'function') onDone();
}

function showToast(msg) {
  const el = document.getElementById('global-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    el.classList.add('hidden');
  }, 2600);
}

function notifyUserEvent(msg) {
  showToast(msg);
  if (navigator.vibrate) {
    try { navigator.vibrate([120, 60, 120]); } catch (_) {}
  }
}

function triggerAlertTone() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch (_) {}
}

function dialPhoneNumber(phone) {
  const clean = String(phone || '').replace(/[^\d+]/g, '');
  if (!clean) {
    showToast('Número no disponible');
    return;
  }
  window.location.href = 'tel:' + clean;
}

function openExternalGoogleMaps(url) {
  window.open(url, '_blank', 'noopener,noreferrer');
}

function openSupportWhatsapp() {
  const num = String(window.appState?.appMeta?.supportWhatsapp || '').replace(/[^\d]/g, '');
  if (!num) {
    showToast('Soporte por chat disponible en la app');
    return;
  }
  window.open('https://wa.me/' + num, '_blank', 'noopener,noreferrer');
}

async function copyTextToClipboard(text, okMsg = 'Copiado ✓') {
  try {
    await navigator.clipboard.writeText(String(text || ''));
    showToast(okMsg);
  } catch (_) {
    showToast('No se pudo copiar');
  }
}

function fileToCompressedDataUrl(file, maxSize = 400, quality = 0.75) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(null);
      img.src = ev.target.result;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

async function logoutApp() {
  try {
    if (auth && typeof auth.signOut === 'function') {
      await auth.signOut();
    }
  } catch (_) {}
  // Conserva los usuarios y datos guardados, solo limpia el usuario activo actual
  window.appState.activeUserId = null;
  window.appState.viewModeOverride = null;
  try {
    localStorage.removeItem(TAXIGO_ACTIVE_UID_KEY);
    localStorage.setItem(TAXIGO_STATE_KEY, JSON.stringify(window.appState));
  } catch (_) {}
  window.location.href = 'index.html';
}
