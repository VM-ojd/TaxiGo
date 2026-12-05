// tarifas-rutas.js — Cálculo de tarifas, tasa BCV, rutas GPS y vehículos de TaxiGo

function formatUsdToBs(usdAmount) {
  const rate = Number(appState.bcvRate) || 45;
  return (Number(usdAmount || 0) * rate).toFixed(2);
}

function getScheduleSurchargeInfo(dateObj) {
  const d = dateObj instanceof Date ? dateObj : new Date();
  const h = d.getHours();
  if (h >= 19 && h <= 20) return { pct: 25, mult: 1.25, label: 'Recargo +25% (7pm - 9pm)' };
  if (h >= 21 && h <= 23) return { pct: 50, mult: 1.50, label: 'Recargo +50% (9pm - 12am)' };
  if (h >= 0 && h <= 5) return { pct: 75, mult: 1.75, label: 'Recargo +75% (12am - 6am)' };
  return { pct: 0, mult: 1.00, label: 'Tarifa Diurna' };
}

function getServicePriceUsd(serviceKey, km) {
  const t = appState.tariffs;
  const sched = getScheduleSurchargeInfo(new Date());
  let base = 0;
  if (serviceKey === 'Moto Go') {
    base = Math.max(Number(t.motoMin), Number(t.motoMin) + (km * Number(t.motoKm)));
  } else if (serviceKey === 'Carro Go') {
    base = Math.max(Number(t.carroMin), Number(t.carroMin) + (km * Number(t.carroKm)));
  } else {
    base = Math.max(Number(t.envioMin), Number(t.envioMin) + (km * Number(t.envioKm)));
  }
  return Number((base * sched.mult).toFixed(2));
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) *
    Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function reverseGeocodeNominatim(lat, lng) {
  try {
    const res = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + lat + '&lon=' + lng);
    const data = await res.json();
    if (data && data.address) {
      const road = data.address.road || data.address.pedestrian || data.address.neighbourhood || data.address.suburb;
      const sector = data.address.suburb || data.address.city_district || data.address.town || '';
      if (road && sector && road !== sector) return road + ', ' + sector;
      if (road) return road + ', Ciudad Ojeda';
    }
    if (data && data.display_name) return data.display_name.split(',').slice(0, 2).join(', ');
  } catch (e) {}
  return 'Punto (' + lat.toFixed(4) + ', ' + lng.toFixed(4) + ')';
}

function getDriverVehiclesList(u) {
  if (!u || (u.role !== 'driver' && !u.plate && !Array.isArray(u.vehicles))) return [];
  if (Array.isArray(u.vehicles) && u.vehicles.length > 0) return u.vehicles;
  if (u.vehicleType && u.plate) {
    return [{
      id: 'veh-main',
      type: u.vehicleType,
      model: u.vehicleModel || '',
      plate: u.plate,
      docs: u.docs || null,
      approved: u.approved === true
    }];
  }
  return [];
}

function getDriverActiveVehicle(u) {
  const list = getDriverVehiclesList(u).filter(v => v.approved);
  if (list.length === 0) return { type: u.vehicleType || 'Moto', model: u.vehicleModel || '', plate: u.plate || '' };
  if (u.activeVehicleType) {
    const found = list.find(v => v.type === u.activeVehicleType);
    if (found) return found;
  }
  return list[0];
}

function getVehicleEmojiForTrip(trip, drv) {
  if (trip && trip.driverVehicleType) return trip.driverVehicleType === 'Carro' ? '🚗' : '🏍️';
  if (trip && trip.service === 'Carro Go') return '🚗';
  if (drv && drv.id) {
    const activeVeh = getDriverActiveVehicle(drv);
    if (activeVeh && activeVeh.type === 'Carro') return '🚗';
  }
  return '🏍️';
}

function createVehicleLeafletIcon(emojiChar) {
  return L.divIcon({
    html: '<div style="font-size:28px;line-height:1;filter:drop-shadow(0 2px 5px rgba(0,0,0,.45))">' + emojiChar + '</div>',
    className: '',
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });
}

function triggerAlertTone(kind) {
  try {
    if (navigator.vibrate) {
      if (kind === 'ride') navigator.vibrate([300, 120, 300, 120, 400]);
      else navigator.vibrate([160, 80, 160]);
    }
  } catch (e) {}

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!window._taxiAudioCtx) window._taxiAudioCtx = new AudioCtx();
    const ctx = window._taxiAudioCtx;
    if (ctx.state === 'suspended') ctx.resume();

    const now = ctx.currentTime;
    const notes = kind === 'ride' ? [784, 987.77, 1174.66, 1318.51] : [659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.13);
      gain.gain.setValueAtTime(0.22, now + idx * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.13 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.13);
      osc.stop(now + idx * 0.13 + 0.24);
    });
  } catch (e) {}
}

function notifyUserEvent(msg, soundKind) {
  triggerAlertTone(soundKind || 'msg');
  showToast(msg);
}
