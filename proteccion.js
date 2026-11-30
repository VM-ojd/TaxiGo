(function () {
  // =========================================================================
  // 0. DESTRABAR CACHÉ DE SERVICE WORKER SIN RALENTIZAR
  // =========================================================================
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => r.update());
    }).catch(() => {});
  }

  // =========================================================================
  // 1. BLOQUEO ANTI-DUPLICADOS (CANCELACIONES Y PAGOS CON INTERNET LENTO)
  // =========================================================================
  const tiemposBloqueo = new WeakMap();
  const TIEMPO_ESPERA_MS = 3500;

  function estaBloqueado(el) {
    const ahora = Date.now();
    const ultimo = tiemposBloqueo.get(el) || 0;
    if (ahora - ultimo < TIEMPO_ESPERA_MS) return true;
    tiemposBloqueo.set(el, ahora);
    return false;
  }

  document.addEventListener('click', function (e) {
    const btn = e.target.closest('button');
    if (!btn || btn.dataset.skipLock === '1') return;

    const txt = (btn.textContent || '').toLowerCase();
    const esAccionCritica =
      txt.includes('cancelar') ||
      txt.includes('reporte de pago') ||
      txt.includes('comprobante') ||
      txt.includes('pedir ahora');

    if (esAccionCritica) {
      if (estaBloqueado(btn)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      btn.style.opacity = '0.65';
      btn.style.pointerEvents = 'none';
      setTimeout(() => {
        btn.style.opacity = '';
        btn.style.pointerEvents = '';
      }, TIEMPO_ESPERA_MS);
    }
  }, true);

  // =========================================================================
  // 2. CANCELAR SIN MOTIVO SI NINGÚN CONDUCTOR HA ACEPTADO LA CARRERA
  // =========================================================================
  const originalOpenCancelModal = window.openCancelReasonModal;
  window.openCancelReasonModal = async function (tripId, role) {
    const trip = (window.appState && Array.isArray(window.appState.trips))
      ? window.appState.trips.find((t) => t.id === tripId)
      : null;

    // Si es pasajero y la carrera sigue en 'searching' (ningún conductor ha aceptado)
    if (role === 'passenger' && trip && trip.status === 'searching') {
      const u = typeof window.getActiveUser === 'function' ? window.getActiveUser() : null;
      const whoLabel = u ? 'Pasajero (' + u.name + ')' : 'Pasajero';

      trip.status = 'cancelled';
      trip.cancelReason = 'Cancelado antes de asignación';
      trip.cancelledBy = whoLabel;

      if (typeof window.cloudPatch === 'function') {
        await window.cloudPatch('trips/' + tripId, {
          status: 'cancelled',
          cancelReason: 'Cancelado antes de asignación',
          cancelledBy: whoLabel
        });
      }
      if (typeof window.saveLocalOnly === 'function') window.saveLocalOnly();
      if (typeof window.syncPassengerTripUI === 'function') window.syncPassengerTripUI();
      const stepDest = document.getElementById('pass-step-destination');
      if (stepDest) stepDest.classList.remove('hidden');
      if (typeof window.showToast === 'function') window.showToast('Solicitud cancelada');
      return;
    }

    if (typeof originalOpenCancelModal === 'function') {
      return originalOpenCancelModal(tripId, role);
    }
  };

  // =========================================================================
  // 3. SELECTOR OBLIGATORIO Y VISIBLE DE EFECTIVO / PAGO MÓVIL AL PEDIR VIAJE
  // =========================================================================
  let metodoPagoSeleccionado = '';

  function asegurarSelectorPagoVisible() {
    const selectOriginal = document.getElementById('pass-payment-method');
    const btnPedir = document.getElementById('btn-request-ride-now');
    if (!selectOriginal || !btnPedir) return;

    const contenedorGrid = selectOriginal.parentElement;
    if (!contenedorGrid || document.getElementById('taxigo-pago-selector-box')) return;

    // Oculta el <select> por defecto para que no pre-seleccione Efectivo sin querer
    selectOriginal.style.display = 'none';
    contenedorGrid.className = 'space-y-2.5';

    const box = document.createElement('div');
    box.id = 'taxigo-pago-selector-box';
    box.className = 'grid grid-cols-2 gap-2';
    box.innerHTML =
      '<button type="button" data-val="Efectivo USD" class="py-3 px-2 rounded-2xl border-2 border-gray-200 bg-gray-50 text-xs font-extrabold text-[#11131a] transition">💵 Efectivo ($)</button>' +
      '<button type="button" data-val="Pago Móvil" class="py-3 px-2 rounded-2xl border-2 border-gray-200 bg-gray-50 text-xs font-extrabold text-[#11131a] transition">📲 Pago Móvil (Bs)</button>';

    function pintarBotonesPago() {
      box.querySelectorAll('button').forEach((b) => {
        const activo = b.dataset.val === metodoPagoSeleccionado;
        b.style.borderColor = activo ? '#00b14f' : '#e5e7eb';
        b.style.background = activo ? 'rgba(0, 177, 79, 0.12)' : '#f9fafb';
        b.style.color = activo ? '#065f46' : '#11131a';
      });
    }

    box.querySelectorAll('button').forEach((b) => {
      b.onclick = () => {
        metodoPagoSeleccionado = b.dataset.val;
        selectOriginal.value = metodoPagoSeleccionado;
        pintarBotonesPago();
      };
    });

    pintarBotonesPago();
    contenedorGrid.insertBefore(box, btnPedir);
  }

  // Intercepta requestRideNow para exigir que haya elegido Efectivo o Pago Móvil
  const originalRequestRideNow = window.requestRideNow;
  window.requestRideNow = async function () {
    if (!metodoPagoSeleccionado) {
      const box = document.getElementById('taxigo-pago-selector-box');
      if (box) {
        box.style.outline = '2px solid #ef4444';
        box.style.borderRadius = '16px';
      }
      if (typeof window.showToast === 'function') {
        window.showToast('⚠️ Elige primero Efectivo o Pago Móvil');
      } else {
        alert('Por favor selecciona si vas a pagar en Efectivo o Pago Móvil.');
      }
      return;
    }

    const selectOriginal = document.getElementById('pass-payment-method');
    if (selectOriginal) selectOriginal.value = metodoPagoSeleccionado;

    if (typeof originalRequestRideNow === 'function') {
      await originalRequestRideNow();
      metodoPagoSeleccionado = '';
    }
  };

  // =========================================================================
  // 4. DATOS DE PAGO MÓVIL DEL CONDUCTOR EN FIREBASE (PERFIL CONDUCTOR)
  // =========================================================================
  function abrirModalConfigPagoMovilConductor() {
    const u = typeof window.getActiveUser === 'function' ? window.getActiveUser() : null;
    if (!u || u.role !== 'driver') return;

    const pmActual = u.pagoMovil || {};
    const modal = document.getElementById('account-submodal');
    const title = document.getElementById('account-submodal-title');
    const body = document.getElementById('account-submodal-body');
    if (!modal || !title || !body) return;

    title.textContent = '📲 Mis Datos de Pago Móvil';
    body.innerHTML =
      '<div class="space-y-3">' +
        '<p class="text-[11px] text-gray-500 font-bold">Estos datos se mostrarán automáticamente al pasajero cuando aceptes una carrera.</p>' +
        '<div><label class="text-[10px] font-extrabold text-gray-600">Banco *</label>' +
        '<input type="text" id="drv-pm-bank" value="' + (pmActual.bank || '') + '" placeholder="Ej: Banco de Venezuela (0102)" class="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-bold" /></div>' +
        '<div><label class="text-[10px] font-extrabold text-gray-600">Cédula o RIF *</label>' +
        '<input type="text" id="drv-pm-ci" value="' + (pmActual.ci || u.cedula || '') + '" placeholder="Ej: V-12345678" class="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-bold" /></div>' +
        '<div><label class="text-[10px] font-extrabold text-gray-600">Teléfono Pago Móvil *</label>' +
        '<input type="tel" id="drv-pm-phone" value="' + (pmActual.phone || u.phone || '') + '" placeholder="Ej: 04141234567" class="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-bold" /></div>' +
        '<button type="button" id="btn-save-drv-pm" class="w-full py-3.5 rounded-2xl bg-[#00b14f] text-white text-xs font-extrabold shadow">💾 Guardar en la Nube</button>' +
      '</div>';

    modal.classList.remove('hidden');

    document.getElementById('btn-save-drv-pm').onclick = async () => {
      const bank = document.getElementById('drv-pm-bank').value.trim();
      const ci = document.getElementById('drv-pm-ci').value.trim().toUpperCase();
      const phone = document.getElementById('drv-pm-phone').value.trim();

      if (!bank || !ci || !phone) {
        if (typeof window.showToast === 'function') window.showToast('Completa Banco, Cédula y Teléfono');
        return;
      }

      const pagoMovil = { bank, ci, phone };
      u.pagoMovil = pagoMovil;

      if (typeof window.cloudPatch === 'function') {
        await window.cloudPatch('users/' + u.id, { pagoMovil });
      }
      if (typeof window.saveLocalOnly === 'function') window.saveLocalOnly();

      modal.classList.add('hidden');
      if (typeof window.showToast === 'function') window.showToast('📲 Datos de Pago Móvil guardados ✓');
    };
  }

  // Inyecta la fila SOLO cuando el conductor abre "Tu cuenta" (nunca al pasajero)
  const originalOpenAccountDrawer = window.openAccountDrawer;
  window.openAccountDrawer = function () {
    if (typeof originalOpenAccountDrawer === 'function') originalOpenAccountDrawer();

    const u = typeof window.getActiveUser === 'function' ? window.getActiveUser() : null;
    const effRole = typeof window.getEffectiveRole === 'function' ? window.getEffectiveRole(u) : (u && u.role);
    if (!u || u.role !== 'driver' || effRole !== 'driver') return;

    const drawerBody = document.getElementById('account-drawer-body');
    if (!drawerBody || document.getElementById('drv-pm-account-row')) return;

    const btnPerfil = Array.from(drawerBody.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Perfil y datos personales')
    );

    if (btnPerfil && btnPerfil.parentElement) {
      const row = document.createElement('button');
      row.id = 'drv-pm-account-row';
      row.type = 'button';
      row.className = 'w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-gray-100';
      row.innerHTML =
        '<div class="flex items-center gap-3">' +
          '<span class="text-base">📲</span>' +
          '<div>' +
            '<p class="text-xs font-extrabold">Mis datos de Pago Móvil</p>' +
            '<p class="text-[10px] text-gray-400 font-bold">Banco, cédula y teléfono para cobrar carreras</p>' +
          '</div>' +
        '</div>' +
        '<span class="text-gray-400 font-bold">›</span>';
      row.onclick = () => abrirModalConfigPagoMovilConductor();
      btnPerfil.parentElement.insertBefore(row, btnPerfil.nextSibling);
    }
  };

  // Al aceptar una carrera, el conductor adjunta automáticamente sus datos de Pago Móvil al viaje en Firebase
  const originalDriverAcceptTrip = window.driverAcceptTrip;
  window.driverAcceptTrip = async function (tripId) {
    const u = typeof window.getActiveUser === 'function' ? window.getActiveUser() : null;
    if (typeof originalDriverAcceptTrip === 'function') {
      await originalDriverAcceptTrip(tripId);
    }
    if (u && u.pagoMovil && typeof window.cloudPatch === 'function') {
      const trip = (window.appState && Array.isArray(window.appState.trips))
        ? window.appState.trips.find((t) => t.id === tripId)
        : null;
      if (trip) trip.driverPagoMovil = u.pagoMovil;
      await window.cloudPatch('trips/' + tripId, { driverPagoMovil: u.pagoMovil });
    }
  };

  // =========================================================================
  // 5. MODAL PARA QUE EL PASAJERO VEA Y COPIE EL PAGO MÓVIL DEL CONDUCTOR
  // =========================================================================
  function abrirModalPagoMovilDelConductor(tripId) {
    const trip = (window.appState && Array.isArray(window.appState.trips))
      ? window.appState.trips.find((t) => t.id === tripId)
      : null;
    if (!trip) return;

    const drv = (window.appState && Array.isArray(window.appState.users))
      ? window.appState.users.find((x) => x.id === trip.driverId) || {}
      : {};

    const pm = trip.driverPagoMovil || drv.pagoMovil || {};
    const bank = pm.bank || 'No registrado en perfil';
    const ci = pm.ci || drv.cedula || 'No registrada';
    const phone = pm.phone || trip.driverPhone || drv.phone || 'No registrado';
    const montoBs = typeof window.formatUsdToBs === 'function'
      ? 'Bs. ' + window.formatUsdToBs(trip.priceUsd)
      : '';

    document.getElementById('modal-pass-ver-pm')?.remove();
    const textToCopy =
      'Pago Móvil TaxiGo\n' +
      'Conductor: ' + (trip.driverName || drv.name || '') + '\n' +
      'Banco: ' + bank + '\n' +
      'Cédula: ' + ci + '\n' +
      'Teléfono: ' + phone +
      (montoBs ? '\nMonto: ' + montoBs + ' ($' + Number(trip.priceUsd).toFixed(2) + ')' : '');

    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="modal-pass-ver-pm" class="fixed inset-0 z-[95] bg-black/80 flex items-center justify-center p-4">' +
        '<div class="bg-white rounded-3xl p-5 max-w-sm w-full space-y-3 shadow-2xl">' +
          '<div class="flex items-center justify-between">' +
            '<h3 class="text-sm font-black text-[#11131a]">📲 Pago Móvil del Conductor</h3>' +
            '<button type="button" onclick="document.getElementById(\'modal-pass-ver-pm\').remove()" class="w-8 h-8 rounded-full bg-gray-100 text-xs font-bold">✕</button>' +
          '</div>' +
          '<p class="text-[11px] text-gray-500 font-semibold">Realiza el pago y envía el capture por el chat del viaje:</p>' +
          '<div class="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs space-y-1.5">' +
            '<p><b>Conductor:</b> ' + (trip.driverName || drv.name || 'Asignado') + '</p>' +
            '<p><b>Banco:</b> ' + bank + '</p>' +
            '<p><b>Cédula:</b> ' + ci + '</p>' +
            '<p><b>Teléfono:</b> ' + phone + '</p>' +
            (montoBs ? '<p><b>Monto a pagar:</b> <span class="text-[#00b14f] font-black">' + montoBs + ' ($' + Number(trip.priceUsd).toFixed(2) + ')</span></p>' : '') +
          '</div>' +
          '<div class="grid grid-cols-2 gap-2 pt-1">' +
            '<button type="button" onclick="document.getElementById(\'modal-pass-ver-pm\').remove()" class="py-3 rounded-2xl bg-gray-100 text-xs font-extrabold">Cerrar</button>' +
            '<button type="button" id="btn-copy-drv-pm" class="py-3 rounded-2xl bg-[#00b14f] text-white text-xs font-extrabold shadow">📋 Copiar datos</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );

    document.getElementById('btn-copy-drv-pm').onclick = () => {
      if (typeof window.copyTextToClipboard === 'function') {
        window.copyTextToClipboard(textToCopy, '📋 Datos de Pago Móvil copiados ✓');
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(textToCopy);
        alert('Datos copiados');
      }
    };
  }

  function llamarTelefono(tel, rol) {
    const limpio = String(tel || '').replace(/[^\d+]/g, '');
    if (!limpio) {
      if (typeof window.showToast === 'function') window.showToast('Teléfono del ' + rol + ' no disponible');
      return;
    }
    window.location.href = 'tel:' + limpio;
  }

  // =========================================================================
  // 6. INYECCIÓN LIMPIA EN VIAJE ACTIVO (PASAJERO Y CONDUCTOR)
  // =========================================================================
  const originalSyncPassengerTripUI = window.syncPassengerTripUI;
  window.syncPassengerTripUI = function () {
    if (typeof originalSyncPassengerTripUI === 'function') originalSyncPassengerTripUI();

    const u = typeof window.getActiveUser === 'function' ? window.getActiveUser() : null;
    if (!u || !window.appState) return;

    const activeTrip = window.appState.trips.find((t) =>
      t.passengerId === u.id && ['accepted', 'heading_pickup', 'arrived_pickup', 'in_progress'].includes(t.status)
    );
    if (!activeTrip) return;

    const box = document.getElementById('active-trip-content');
    if (!box || box.querySelector('#pass-extra-actions-row')) return;

    const gridBotones = box.querySelector('.grid.grid-cols-2');
    if (!gridBotones) return;

    const drv = (window.appState.users || []).find((x) => x.id === activeTrip.driverId) || {};
    const telConductor = activeTrip.driverPhone || drv.phone || '';

    const extraRow = document.createElement('div');
    extraRow.id = 'pass-extra-actions-row';
    extraRow.className = 'grid grid-cols-2 gap-2';
    extraRow.innerHTML =
      '<button type="button" id="btn-pass-ver-pm" class="py-3 rounded-2xl bg-[#00b14f] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow">📲 Pago Móvil</button>' +
      '<button type="button" id="btn-pass-llamar-drv" class="py-3 rounded-2xl bg-gray-100 text-[#11131a] text-xs font-extrabold flex items-center justify-center gap-1.5 border border-gray-200">📞 Llamar</button>';

    gridBotones.parentElement.insertBefore(extraRow, gridBotones);

    document.getElementById('btn-pass-ver-pm').onclick = () => abrirModalPagoMovilDelConductor(activeTrip.id);
    document.getElementById('btn-pass-llamar-drv').onclick = () => llamarTelefono(telConductor, 'conductor');
  };

  // Botón Llamar también para el CONDUCTOR en su tarjeta de viaje activo
  const originalRenderDriverDashboard = window.renderDriverDashboard;
  window.renderDriverDashboard = function () {
    if (typeof originalRenderDriverDashboard === 'function') originalRenderDriverDashboard();

    const u = typeof window.getActiveUser === 'function' ? window.getActiveUser() : null;
    if (!u || !window.appState) return;

    const activeTrip = window.appState.trips.find((t) =>
      t.driverId === u.id && ['accepted', 'heading_pickup', 'arrived_pickup', 'in_progress'].includes(t.status)
    );
    if (!activeTrip) return;

    const activeBox = document.getElementById('drv-active-trip-box');
    if (!activeBox || activeBox.querySelector('#btn-drv-llamar-pass')) return;

    const grid3 = activeBox.querySelector('.grid.grid-cols-3');
    if (!grid3) return;

    grid3.className = 'grid grid-cols-4 gap-1.5';
    const btnCall = document.createElement('button');
    btnCall.id = 'btn-drv-llamar-pass';
    btnCall.type = 'button';
    btnCall.className = 'py-2.5 rounded-xl bg-[#00b14f] text-white text-[11px] font-extrabold';
    btnCall.textContent = '📞 Llamar';
    btnCall.onclick = () => llamarTelefono(activeTrip.passengerPhone, 'pasajero');

    grid3.insertBefore(btnCall, grid3.children[1]);
  };

  // Engancha también el selector de pago cuando se abre el paso de vehículos
  const originalRenderHiddenTariffVehicles = window.renderHiddenTariffVehicles;
  window.renderHiddenTariffVehicles = function () {
    if (typeof originalRenderHiddenTariffVehicles === 'function') originalRenderHiddenTariffVehicles();
    asegurarSelectorPagoVisible();
  };

  asegurarSelectorPagoVisible();
})();
