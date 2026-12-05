// firebase-core.js · Núcleo Firebase y sesión para TaxiGo

const FB_CFG_KEY = 'taxigo_firebase_config_v1';
const STATE_KEY = 'taxigo_local_state_v1';

// Pon aquí tus datos de Firebase si aún no están guardados en el navegador
const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  databaseURL: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

function readConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(FB_CFG_KEY) || 'null');
    if (saved && saved.apiKey) return saved;
  } catch (_) {}
  return FIREBASE_CONFIG;
}

function saveFirebaseConfig(cfg) {
  try {
    localStorage.setItem(FB_CFG_KEY, JSON.stringify(cfg));
  } catch (_) {}
}

const cfg = readConfig();

let app = null;
let auth = null;
let rtdb = null;

if (typeof firebase !== 'undefined') {
  try {
    if (!firebase.apps.length) {
      app = firebase.initializeApp(
        cfg.apiKey && cfg.projectId
          ? cfg
          : {
              apiKey: "AIzaSyDemoKeyTaxiGo",
              authDomain: "taxigo-app.firebaseapp.com",
              databaseURL: "https://taxigo-app-default-rtdb.firebaseio.com",
              projectId: "taxigo-app"
            }
      );
    } else {
      app = firebase.app();
    }
    if (typeof firebase.auth === 'function') auth = firebase.auth();
    if (typeof firebase.database === 'function' && cfg.databaseURL) rtdb = firebase.database();
  } catch (err) {
    console.warn('Firebase init:', err);
  }
}

var db = rtdb;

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
    localStorage.setItem(STATE_KEY, JSON.stringify(window.appState));
  } catch (_) {}
}

function loadLocalSession() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        window.appState = Object.assign({}, window.appState, parsed);
      }
    }
  } catch (_) {}

  if (!Array.isArray(window.appState.users)) window.appState.users = [];
  if (!Array.isArray(window.appState.trips)) window.appState.trips = [];

  if (auth && auth.currentUser) {
    const cu = auth.currentUser;
    const match = window.appState.users.find(
      u => u.id === cu.uid || u.uid === cu.uid ||
      (u.email && cu.email && u.email.toLowerCase() === cu.email.toLowerCase())
    );
    if (match) {
      window.appState.activeUserId = match.id;
    } else if (!window.appState.activeUserId) {
      window.appState.activeUserId = cu.uid;
    }
  }

  if (!window.appState.activeUserId && window.appState.users.length > 0) {
    const owner = window.appState.users.find(u => u.role === 'owner' || u.isOwner === true);
    window.appState.activeUserId = (owner || window.appState.users[0]).id;
  }

  saveLocalOnly();
}

function getActiveUser() {
  const users = Array.isArray(window.appState.users) ? window.appState.users : [];
  if (!users.length) return null;

  if (window.appState.activeUserId) {
    const byActive = users.find(u => u.id === window.appState.activeUserId || u.uid === window.appState.activeUserId);
    if (byActive) return byActive;
  }

  if (auth && auth.currentUser) {
    const cu = auth.currentUser;
    const byAuth = users.find(
      u => u.id === cu.uid || u.uid === cu.uid ||
      (u.email && cu.email && u.email.toLowerCase() === cu.email.toLowerCase())
    );
    if (byAuth) return byAuth;
  }

  return users.find(u => u.role === 'owner' || u.isOwner === true) || users[0] || null;
}

function getDriverActiveVehicle(user) {
  if (!user) return { type: 'Moto', model: '', plate: '' };
  return {
    type: user.vehicleType || 'Moto',
    model: user.vehicleModel || '',
    plate: user.plate || ''
  };
}

function cleanPath(p) {
  return String(p || '').replace(/^\/+|\/+$/g, '');
}

async function cloudGet(path) {
  const clean = cleanPath(path);
  if (rtdb) {
    try {
      const snap = await rtdb.ref(clean).once('value');
      return snap.val();
    } catch (e) {
      console.warn('cloudGet:', e);
    }
  }
  const parts = clean.split('/');
  let cur = window.appState;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object') return null;
    cur = cur[part];
  }
  return cur ?? null;
}

async function cloudPut(path, value) {
  const clean = cleanPath(path);
  if (rtdb) {
    try {
      await rtdb.ref(clean).set(value);
    } catch (e) {
      console.warn('cloudPut:', e);
    }
  }
  const parts = clean.split('/');
  if (parts[0] === 'trips' && parts.length === 2 && value && value.id) {
    const idx = window.appState.trips.findIndex(t => t.id === value.id);
    if (idx >= 0) window.appState.trips[idx] = value;
    else window.appState.trips.unshift(value);
    saveLocalOnly();
  } else if (parts[0] === 'users' && parts.length === 2 && value) {
    const uid = parts[1];
    const item = Object.assign({ id: uid }, value);
    const idx = window.appState.users.findIndex(u => u.id === uid);
    if (idx >= 0) window.appState.users[idx] = Object.assign({}, window.appState.users[idx], item);
    else window.appState.users.push(item);
    saveLocalOnly();
  }
}

async function cloudPatch(path, patchObj) {
  const clean = cleanPath(path);
  if (rtdb) {
    try {
      await rtdb.ref(clean).update(patchObj);
    } catch (e) {
      console.warn('cloudPatch:', e);
    }
  }
  const parts = clean.split('/');
  if (parts[0] === 'users' && parts.length === 2) {
    const u = window.appState.users.find(x => x.id === parts[1] || x.uid === parts[1]);
    if (u) Object.assign(u, patchObj);
  } else if (parts[0] === 'trips' && parts.length === 2) {
    const t = window.appState.trips.find(x => x.id === parts[1]);
    if (t) Object.assign(t, patchObj);
  } else if (parts[0] === 'trips' && parts.length === 4 && parts[2] === 'chat') {
    const t = window.appState.trips.find(x => x.id === parts[1]);
    if (t && t.chat && t.chat[parts[3]]) Object.assign(t.chat[parts[3]], patchObj);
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
        const merged = [...cloudList];
        for (const lu of localUsers) {
          const exists = merged.some(
            cu => cu.id === lu.id ||
            (cu.email && lu.email && cu.email.toLowerCase() === lu.email.toLowerCase())
          );
          if (!exists) merged.push(lu);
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
      console.warn('syncFromCloud:', e);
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
  window.appState.activeUserId = null;
  window.appState.viewModeOverride = null;
  saveLocalOnly();
  window.location.href = 'index.html';
}
