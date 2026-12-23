// ==================== TARIFAS Y RUTAS · TAXIGO ====================

const TARIFAS_CONFIG = {
  Moto: {
    baseMinKm: 1.4,
    basePriceUsd: 1.10,
    extraPerKmUsd: 0.70
  },
  Envío: {
    baseMinKm: 1.4,
    basePriceUsd: 1.20,
    extraPerKmUsd: 0.70
  }
};

function getLiveTariffConfig(serviceType = 'Moto') {
  const baseCfg = TARIFAS_CONFIG[serviceType] || TARIFAS_CONFIG.Moto;
  const cloud = (typeof appState !== 'undefined' && appState?.tariffs) ? appState.tariffs : null;
  if (!cloud) return baseCfg;

  if (serviceType === 'Envío') {
    return {
      baseMinKm: Number(cloud.envioMinKm) || baseCfg.baseMinKm,
      basePriceUsd: Number(cloud.envioMin) || baseCfg.basePriceUsd,
      extraPerKmUsd: Number(cloud.envioKm) || baseCfg.extraPerKmUsd
    };
  }

  return {
    baseMinKm: Number(cloud.motoMinKm) || baseCfg.baseMinKm,
    basePriceUsd: Number(cloud.motoMin) || baseCfg.basePriceUsd,
    extraPerKmUsd: Number(cloud.motoKm) || baseCfg.extraPerKmUsd
  };
}

function getActiveHourlySurchargePct() {
  const list = (typeof appState !== 'undefined' && appState?.appMeta?.hourlySurcharges) || [];
  const currentHour = new Date().getHours();
  let maxPct = 0;

  for (const item of list) {
    if (item.active === false) continue;
    const start = Number(item.startHour);
    const end = Number(item.endHour);
    const pct = Number(item.percent || 0);
    const inRange = start <= end
      ? (currentHour >= start && currentHour <= end)
      : (currentHour >= start || currentHour <= end);
    if (inRange && pct > maxPct) maxPct = pct;
  }
  return maxPct;
}

function calculateRideFareUsd(km, serviceType = 'Moto') {
  const distKm = Math.max(0, Number(km) || 0);
  const cfg = getLiveTariffConfig(serviceType);

  let subtotal = cfg.basePriceUsd;
  const extraMeters = Math.max(0, (distKm - cfg.baseMinKm) * 1000);
  if (extraMeters > 0) {
    subtotal = cfg.basePriceUsd + ((extraMeters / 1000) * cfg.extraPerKmUsd);
  }

  const surchargePct = getActiveHourlySurchargePct();
  if (surchargePct > 0) {
    subtotal = subtotal * (1 + surchargePct / 100);
  }

  return Number(subtotal.toFixed(2));
}

function formatUsdToBs(usdAmount) {
  const rate = Number((typeof appState !== 'undefined' && appState?.bcvRate) || 45);
  return (Number(usdAmount || 0) * rate).toFixed(2);
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = deg => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
