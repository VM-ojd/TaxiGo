// ==========================================
// MÓDULO ÚNICO DE PRECIOS, RECARGOS, BCV Y RUTAS
// ==========================================

const TARIFAS_BASE = {
  moto: {
    nombre: 'Moto Go',
    minima: 1.10,
    porKm: 0.75
  },
  carro: {
    nombre: 'Carro Go',
    minima: 2.80,
    porKm: 1.15
  }
};

// Recargos nocturnos exactos
function obtenerRecargoHorario(fecha = new Date()) {
  const hora = fecha.getHours();
  if (hora >= 18 && hora <= 20) {
    return { porcentaje: 25, multiplicador: 1.25, etiqueta: 'Recargo +25% (6:00 p.m. - 9:00 p.m.)' };
  }
  if (hora >= 21 && hora <= 23) {
    return { porcentaje: 50, multiplicador: 1.50, etiqueta: 'Recargo +50% (9:00 p.m. - 12:00 a.m.)' };
  }
  if (hora >= 0 && hora <= 5) {
    return { porcentaje: 75, multiplicador: 1.75, etiqueta: 'Recargo +75% (12:00 a.m. - 6:00 a.m.)' };
  }
  return { porcentaje: 0, multiplicador: 1.00, etiqueta: 'Tarifa Diurna' };
}

// Tasa BCV automática con caché de 30 minutos
async function obtenerTasaBCV() {
  const cacheGuardado = JSON.parse(localStorage.getItem('taxigo_bcv_cache') || 'null');
  const ahora = Date.now();

  if (cacheGuardado && (ahora - cacheGuardado.timestamp < 30 * 60 * 1000)) {
    return cacheGuardado.tasa;
  }

  try {
    const res = await fetch('https://ve.dolarapi.com/v1/dolares/oficial');
    if (res.ok) {
      const data = await res.json();
      const tasa = Number(data.promedio || data.venta || data.precio);
      if (tasa > 10) {
        const tasaFija = Number(tasa.toFixed(2));
        localStorage.setItem('taxigo_bcv_cache', JSON.stringify({ tasa: tasaFija, timestamp: ahora }));
        return tasaFija;
      }
    }
  } catch (e) {
    console.warn('Usando tasa BCV de respaldo local');
  }

  return cacheGuardado ? cacheGuardado.tasa : 0;
}

// Cálculo exacto de tarifa en USD y Bolívares
async function calcularPrecioCarrera(tipoVehiculo, distanciaKm, tarifasPersonalizadas = null) {
  const cfg = (tarifasPersonalizadas && tarifasPersonalizadas[tipoVehiculo])
    ? tarifasPersonalizadas[tipoVehiculo]
    : TARIFAS_BASE[tipoVehiculo];

  const km = Math.max(0, Number(distanciaKm) || 0);
  const recargo = obtenerRecargoHorario();
  const tasaBCV = await obtenerTasaBCV();

  const subtotalUsd = cfg.minima + (km * cfg.porKm);
  const totalUsd = Number((subtotalUsd * recargo.multiplicador).toFixed(2));
  const totalBs = tasaBCV > 0 ? Number((totalUsd * tasaBCV).toFixed(2)) : 0;

  return {
    tipo: tipoVehiculo,
    distanciaKm: Number(km.toFixed(2)),
    usd: totalUsd,
    bs: totalBs,
    tasaBCV,
    recargoPorcentaje: recargo.porcentaje,
    recargoEtiqueta: recargo.etiqueta
  };
}

// Cálculo de ruta y distancia (OSRM con respaldo Haversine si tarda)
async function calcularRutaYDistancia(lat1, lon1, lat2, lon2) {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);

    const url = `https://router.project-osrm.org/route/v1/driving/${lon1},${lat1};${lon2},${lat2}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (data.routes && data.routes.length > 0) {
        const ruta = data.routes[0];
        return {
          distanciaKm: Number((ruta.distance / 1000).toFixed(2)),
          duracionMin: Math.max(1, Math.round(ruta.duration / 60)),
          coordenadas: ruta.geometry.coordinates.map(c => [c[1], c[0]])
        };
      }
    }
  } catch (e) {
    console.warn('OSRM lento, usando cálculo directo de respaldo');
  }

  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) ** 2;
  const distRecta = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distEstimada = Number((distRecta * 1.25).toFixed(2));

  return {
    distanciaKm: distEstimada,
    duracionMin: Math.max(2, Math.round(distEstimada * 2.5)),
    coordenadas: [[lat1, lon1], [lat2, lon2]]
  };
}
