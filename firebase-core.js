// firebase-core.js — Núcleo compartido de TaxiGo (taxigo-ojeda)
const firebaseConfig = {
  apiKey: "AIzaSyCeen82DDXDg-wp2BWfnErEAtrDmjiZq8w",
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
auth.languageCode = 'es';

const DB_BASE_URL = "https://taxigo-ojeda-default-rtdb.firebaseio.com";
const OWNER_UID = "9ZBIUfBl1VX6ubsQA6m0wcCu68u2";
const STORAGE_KEY = 'taxigo_ojeda_v14_email';

const DEFAULT_TERMS_TEXT =
  '1. ALCANCE DEL SERVICIO: TaxiGo actúa como plataforma tecnológica de intermediación que conecta a pasajeros y remitentes con conductores independientes de motocicletas y vehículos en Ciudad Ojeda y zonas cercanas.\n\n' +
  '2. VERIFICACIÓN DE IDENTIDAD: Todo usuario y conductor debe registrarse con datos reales, cédula vigente, selfie en vivo y documentos del vehículo (placa, carnet, licencia, carta médica y RCV). La administración se reserva el derecho de aprobar, pausar o dar de baja cuentas con datos inconsistentes.\n\n' +
  '3. TARIFAS Y RECARGOS: Los montos se calculan automáticamente según distancia GPS y horario (tarifa diurna desde 6:00 a.m., +25% de 7:00 p.m. a 9:00 p.m., +50% de 9:00 p.m. a 12:00 a.m. y +75% de 12:00 a.m. a 6:00 a.m.). El pasajero debe confirmar el método de pago antes de solicitar.\n\n' +
  '4. ENVÍOS Y ENCOMIENDAS: En servicios Express queda estrictamente prohibido enviar dinero en efectivo sin declarar, sustancias ilícitas, armas, explosivos o mercancía de procedencia ilegal. El remitente es responsable del contenido declarado.\n\n' +
  '5. LIQUIDACIÓN DE COMISIONES: Los conductores se comprometen a reportar y liquidar puntualmente el porcentaje de comisión acordado mediante Pago Móvil oficial de TaxiGo.\n\n' +
  '6. SEGURIDAD Y CANCELACIONES: El uso de casco protector es obligatorio en traslados en moto. Las cancelaciones reiteradas sin justificación válida pueden generar suspensión temporal de la cuenta.';

const DEFAULT_MISSION_TEXT =
  '🎯 MISIÓN\nBrindar a los habitantes y comercios de Ciudad Ojeda una plataforma de movilidad urbana y envíos express rápida, segura y accesible, conectando a pasajeros con conductores verificados mediante tecnología confiable y tarifas justas.\n\n' +
  '🚀 VISIÓN\nConsolidarnos como la aplicación líder de mototaxis, traslados y logística ligera en la Costa Oriental del Lago y Venezuela, destacando por la seguridad de nuestros usuarios, el respaldo a nuestros conductores y la innovación continua.';

let appState = {
  bcvRate: 45.00,
  commissionPct: 10,
  ownerActionPin: '2026',
  tariffs: { motoMin: 1.10, motoKm: 0.75, carroMin: 2.80, carroKm: 1.15, envioMin: 1.10, envioKm: 0.75 },
  appMeta: {
    name: 'TaxiGo',
    city: 'Ciudad Ojeda, Zulia, Venezuela',
    supportWhatsapp: '0412-0000000',
    emergencyPhone: '911',
    terms: DEFAULT_TERMS_TEXT,
    missionVision: DEFAULT_MISSION_TEXT
  },
  ownerPayment: { bank: 'Banco de Venezuela (0102)', phone: '0412-0000000', ci: 'V-00000000', name: 'Administración TaxiGo' },
  driverBroadcast: null,
  users: [],
  trips: [],
  commissionReports: [],
  profileRequests: [],
  supportThreads: {},
  activeUserId: null,
  viewModeOverride: null
};

let isAuthFlowBusy = false;

async function getFreshAuthToken() {
  const cu = auth.currentUser;
  if (!cu) return '';
  try { return await cu.getIdToken(false); } catch (e) { return ''; }
}

async function buildAuthDbUrl(path, extraParams) {
  const cleanPath = String(path || '').replace(/^\/+/, '');
  const base = DB_BASE_URL + '/' + cleanPath + '.json';
  const tok = await getFreshAuthToken();
  const qs = [];
  if (tok) qs.push('auth=' + encodeURIComponent(tok));
  if (extraParams) qs.push(extraParams);
  return qs.length ? base + '?' + qs.join('&') : base;
}

async function cloudPut(path, data) {
  try {
    const url = await buildAuthDbUrl(path);
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return res.ok;
  } catch (e) { return false; }
}

async function cloudPatch(path, data) {
  try {
    const url = await buildAuthDbUrl(path);
    const res = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return res.ok;
  } catch (e) { return false; }
}

async function cloudDelete(path) {
  try {
    const url = await buildAuthDbUrl(path);
    await fetch(url, { method: 'DELETE' });
  } catch (e) {}
}

async function cloudGet(path) {
  try {
    const url = await buildAuthDbUrl(path, 't=' + Date.now());
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch (e) { return null; }
}

function loadLocalSession() {
  try {
    const savedId = localStorage.getItem(STORAGE_KEY + '_activeId');
    const savedMode = localStorage.getItem(STORAGE_KEY + '_viewMode');
    if (savedId) appState.activeUserId = savedId;
    if (savedMode) appState.viewModeOverride = savedMode;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      appState = Object.assign(appState, parsed);
      appState.activeUserId = savedId || null;
      appState.viewModeOverride = savedMode || null;
    }
  } catch (e) {}
}

function saveLocalOnly() {
  try {
    if (appState.activeUserId) localStorage.setItem(STORAGE_KEY + '_activeId', appState.activeUserId);
    else localStorage.removeItem(STORAGE_KEY + '_activeId');
    if (appState.viewModeOverride) localStorage.setItem(STORAGE_KEY + '_viewMode', appState.viewModeOverride);
    else localStorage.removeItem(STORAGE_KEY + '_viewMode');
    const copy = Object.assign({}, appState);
    delete copy.activeUserId;
    delete copy.viewModeOverride;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
  } catch (e) {}
}

async function syncFromCloud(onUpdatedCallback) {
  try {
    const cu = auth.currentUser;
    const cfg = await cloudGet('config');
    if (cfg && typeof cfg === 'object') {
      if (cfg.bcvRate) appState.bcvRate = cfg.bcvRate;
      if (cfg.commissionPct !== undefined) appState.commissionPct = cfg.commissionPct;
      if (cfg.ownerActionPin) appState.ownerActionPin = String(cfg.ownerActionPin);
      if (cfg.tariffs) appState.tariffs = Object.assign(appState.tariffs, cfg.tariffs);
      if (cfg.appMeta) appState.appMeta = Object.assign(appState.appMeta, cfg.appMeta);
      if (cfg.ownerPayment) appState.ownerPayment = cfg.ownerPayment;
      appState.driverBroadcast = cfg.driverBroadcast || null;
    }

    if (!cu) return;

    const [usersData, tripsData, commData, supData] = await Promise.all([
      cloudGet('users'),
      cloudGet('trips'),
      cloudGet('commissionReports'),
      cloudGet('supportThreads')
    ]);

    if (usersData && typeof usersData === 'object') {
      appState.users = Object.values(usersData).filter(u => u && u.id);
    } else if (usersData === null) {
      appState.users = [];
    }

    if (tripsData && typeof tripsData === 'object') {
      appState.trips = Object.values(tripsData).filter(t => t && t.id).reverse();
    } else if (tripsData === null) {
      appState.trips = [];
    }

    if (commData && typeof commData === 'object') {
      appState.commissionReports = Object.values(commData).filter(r => r && r.id).reverse();
    }

    if (supData && typeof supData === 'object') {
      appState.supportThreads = supData;
      const extractedReqs = Object.values(supData)
        .filter(th => th && th.profileRequest && th.profileRequest.id)
        .map(th => th.profileRequest);
      appState.profileRequests = extractedReqs.reverse();
    } else if (supData === null) {
      appState.supportThreads = {};
      appState.profileRequests = [];
    }

    saveLocalOnly();
    if (typeof onUpdatedCallback === 'function') onUpdatedCallback();
  } catch (e) {}
}

function getActiveUser() {
  if (!appState.activeUserId) return null;
  if (appState.activeUserId === OWNER_UID || appState.activeUserId === 'OWNER') {
    return { id: OWNER_UID, name: 'Dueño TaxiGo', role: 'owner', approved: true };
  }
  return appState.users.find(u => u.id === appState.activeUserId) || null;
}

function getEffectiveRole(u) {
  if (!u) return null;
  if (u.role === 'owner' || u.id === OWNER_UID) return 'owner';
  if (appState.viewModeOverride === 'passenger' || appState.viewModeOverride === 'driver') {
    return appState.viewModeOverride;
  }
  return u.role;
}

function showToast(msg) {
  const t = document.getElementById('global-toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.add('hidden'), 3500);
}

function togglePassVisibility(inputId, btnEl) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  if (inp.type === 'password') {
    inp.type = 'text';
    if (btnEl) btnEl.textContent = '🙈';
  } else {
    inp.type = 'password';
    if (btnEl) btnEl.textContent = '👁️';
  }
}

function fileToCompressedDataUrl(file, maxW = 480, quality = 0.65) {
  return new Promise(resolve => {
    if (!file) return resolve('');
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxW / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve('');
      img.src = e.target.result;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

function copyTextToClipboard(text, successMsg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text)
      .then(() => showToast(successMsg || '¡Copiado al portapapeles! ✓'))
      .catch(() => fallbackCopyText(text, successMsg));
  } else {
    fallbackCopyText(text, successMsg);
  }
}

function fallbackCopyText(text, successMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  try {
    document.execCommand('copy');
    showToast(successMsg || '¡Copiado al portapapeles! ✓');
  } catch (e) {}
  document.body.removeChild(ta);
}

function dialPhoneNumber(rawPhone) {
  const clean = String(rawPhone || '').replace(/[^0-9+]/g, '');
  if (!clean) return showToast('Número de teléfono no disponible');
  window.location.href = 'tel:' + clean;
}

function openExternalGoogleMaps(url) {
  try {
    if (window.Telegram && window.Telegram.WebApp && typeof window.Telegram.WebApp.openLink === 'function') {
      window.Telegram.WebApp.openLink(url);
    } else {
      window.open(url, '_blank', 'noopener');
    }
  } catch (e) { window.open(url, '_blank'); }
}

function openSupportWhatsapp() {
  const clean = (appState.appMeta.supportWhatsapp || '').replace(/[^0-9]/g, '');
  const wa = clean.startsWith('0') ? '58' + clean.slice(1) : clean;
  openExternalGoogleMaps('https://wa.me/' + wa + '?text=' + encodeURIComponent('Hola Soporte TaxiGo, necesito ayuda.'));
}

async function logoutApp() {
  try { await auth.signOut(); } catch (e) {}
  appState.activeUserId = null;
  appState.viewModeOverride = null;
  localStorage.removeItem(STORAGE_KEY + '_activeId');
  localStorage.removeItem(STORAGE_KEY + '_viewMode');
  window.location.href = 'index.html';
        }
