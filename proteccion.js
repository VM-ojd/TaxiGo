(function () {
  // =========================================================================
  // 0. DESTRABAR CACHÉ VIEJO AUTOMÁTICAMENTE
  // =========================================================================
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => r.update());
    });
  }

  // =========================================================================
  // 1. BLOQUEO ANTI-DUPLICADOS (CANCELAR Y COMPROBANTES CON INTERNET LENTO)
  // =========================================================================
  const tiemposBloqueo = new WeakMap();
  const TIEMPO_ESPERA_MS = 3500;

  function estaBloqueado(elemento) {
    const ahora = Date.now();
    const ultimoToque = tiemposBloqueo.get(elemento) || 0;
    if (ahora - ultimoToque < TIEMPO_ESPERA_MS) return true;
    tiemposBloqueo.set(elemento, ahora);
    return false;
  }

  document.addEventListener('click', function (e) {
    const btn = e.target.closest('button, a, [role="button"]');
    if (!btn || btn.dataset.autoCancelado === '1') return;

    const texto = (btn.textContent || '').toLowerCase();
    if (
      texto.includes('cancelar') ||
      texto.includes('comprobante') ||
      texto.includes('subir pago') ||
      texto.includes('enviar pago')
    ) {
      if (estaBloqueado(btn)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      btn.style.opacity = '0.6';
      btn.style.pointerEvents = 'none';
      setTimeout(() => {
        btn.style.opacity = '';
        btn.style.pointerEvents = '';
      }, TIEMPO_ESPERA_MS);
    }
  }, true);

  // =========================================================================
  // 2. LEER DATOS REALES DESDE FIREBASE / ESTADO DE LA APP
  // =========================================================================
  let cacheFirebaseConductor = null;

  function extraerCamposPM(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const pm = obj.pagoMovil || obj.pago_movil || obj.datosPagoMovil || obj.driverPagoMovil || obj;
    const banco = pm.banco || pm.bank || obj.banco || obj.bank || '';
    const cedula = pm.cedula || pm.ci || pm.dni || obj.cedula || obj.ci || '';
    const telefono = pm.telefono || pm.phone || pm.celular || obj.telefono || obj.phone || '';
    const nombre = obj.nombre || obj.name || obj.driverName || obj.conductorNombre || '';
    if (banco || cedula || telefono) {
      return { nombre, banco, cedula, telefono };
    }
    return null;
  }

  async function buscarConductorEnFirebase(driverId, driverName) {
    try {
      // 1. Revisa si appState o variables globales ya tienen la lista de usuarios/conductores
      const listas = [
        window.appState && window.appState.users,
        window.appState && window.appState.drivers,
        window.users,
        window.drivers
      ].filter(Boolean);

      for (const lista of listas) {
        const arr = Array.isArray(lista) ? lista : Object.values(lista);
        const encontrado = arr.find(
          (u) =>
            (driverId && (u.id === driverId || u.uid === driverId)) ||
            (driverName && (u.nombre || u.name || '').toLowerCase() === driverName.toLowerCase())
        );
        const datos = extraerCamposPM(encontrado);
        if (datos) {
          cacheFirebaseConductor = datos;
          return datos;
        }
      }

      // 2. Consulta directa a Firebase Realtime Database si está inicializado
      if (window.firebase && typeof window.firebase.database === 'function') {
        const db = window.firebase.database();
        const rutas = ['users', 'drivers', 'conductores', 'usuarios'];
        for (const ruta of rutas) {
          if (driverId) {
            const snap = await db.ref(ruta + '/' + driverId).once('value');
            const val = snap.val();
            const datos = extraerCamposPM(val);
            if (datos) {
              cacheFirebaseConductor = datos;
              return datos;
            }
          }
          const snapTodos = await db.ref(ruta).once('value');
          const todos = snapTodos.val();
          if (todos) {
            const arr = Object.values(todos);
            const match = arr.find(
              (u) =>
                (driverId && (u.id === driverId || u.uid === driverId)) ||
                (driverName && (u.nombre || u.name || '').toLowerCase() === driverName.toLowerCase())
            );
            const datos = extraerCamposPM(match);
            if (datos) {
              cacheFirebaseConductor = datos;
              return datos;
            }
          }
        }
      }
    } catch (_) {}
    return cacheFirebaseConductor;
  }

  function obtenerDatosViajeActual() {
    let info = {
      driverId: '',
      nombreConductor: '',
      telConductor: '',
      telPasajero: '',
      banco: '',
      cedula: '',
      telefonoPM: '',
      montoBs: ''
    };

    const texto = document.body.textContent || '';
    const matchBs = texto.match(/Bs\.\s*[\d.,]+/i);
    if (matchBs) info.montoBs = matchBs[0];

    // Extrae el nombre visible en la tarjeta del viaje (ej. "Willy antonio")
    const elPlaca = Array.from(document.querySelectorAll('div, p, span')).find((el) =>
      /·\s*[A-Z0-9]{5,8}/.test(el.textContent || '')
    );
    if (elPlaca && elPlaca.previousElementSibling) {
      info.nombreConductor = (elPlaca.previousElementSibling.textContent || '').trim();
    }

    try {
      const listasViajes = [
        window.appState && window.appState.trips,
        window.appState && window.appState.activeTrip ? [window.appState.activeTrip] : null,
        window.trips,
        window.currentTrip ? [window.currentTrip] : null
      ].filter(Boolean);

      for (const lista of listasViajes) {
        const arr = Array.isArray(lista) ? lista : Object.values(lista);
        const activo = arr.find(
          (t) =>
            t &&
            t.status &&
            !['completed', 'cancelled', 'finalizado', 'cancelado'].includes(String(t.status).toLowerCase())
        );
        if (activo) {
          info.driverId = activo.driverId || activo.conductorId || activo.driverUid || '';
          info.nombreConductor = activo.driverName || activo.conductorNombre || info.nombreConductor;
          info.telConductor = activo.driverPhone || activo.conductorTelefono || activo.driverTel || '';
          info.telPasajero = activo.passengerPhone || activo.pasajeroTelefono || activo.userPhone || activo.phone || '';

          const pm = extraerCamposPM(activo);
          if (pm) {
            info.banco = pm.banco;
            info.cedula = pm.cedula;
            info.telefonoPM = pm.telefono;
          }
          break;
        }
      }
    } catch (_) {}

    if (cacheFirebaseConductor) {
      info.banco = info.banco || cacheFirebaseConductor.banco;
      info.cedula = info.cedula || cacheFirebaseConductor.cedula;
      info.telefonoPM = info.telefonoPM || cacheFirebaseConductor.telefono;
      info.telConductor = info.telConductor || cacheFirebaseConductor.telefono;
    }

    return info;
  }

  function realizarLlamada(telefono, rolDestino) {
    const limpio = String(telefono || '').replace(/[^\d+]/g, '');
    if (!limpio) {
      alert('No se encontró el número de teléfono del ' + rolDestino + '. Puedes contactarlo por el Chat.');
      return;
    }
    window.location.href = 'tel:' + limpio;
  }

  // =========================================================================
  // 3. MODAL DE PAGO MÓVIL (LEE FIREBASE EN TIEMPO REAL)
  // =========================================================================
  async function abrirModalPagoMovilPasajero() {
    const existente = document.getElementById('taxigo-modal-pm');
    if (existente) existente.remove();

    let datos = obtenerDatosViajeActual();

    const overlay = document.createElement('div');
    overlay.id = 'taxigo-modal-pm';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.65);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';

    const caja = document.createElement('div');
    caja.style.cssText = 'background:#fff;border-radius:20px;padding:20px;width:100%;max-width:380px;font-family:sans-serif;box-shadow:0 20px 25px -5px rgba(0,0,0,0.2);';
    caja.innerHTML =
      '<h3 style="margin:0 0 6px;font-size:18px;color:#0f172a;">📲 Pago Móvil del Conductor</h3>' +
      '<p style="margin:0 0 12px;font-size:12px;color:#64748b;">Cargando datos desde Firebase...</p>';

    overlay.appendChild(caja);
    document.body.appendChild(overlay);

    // Busca en Firebase los datos del conductor que agarró la carrera
    const desdeFB = await buscarConductorEnFirebase(datos.driverId, datos.nombreConductor);
    if (desdeFB) {
      datos.banco = datos.banco || desdeFB.banco;
      datos.cedula = datos.cedula || desdeFB.cedula;
      datos.telefonoPM = datos.telefonoPM || desdeFB.telefono;
    }

    const telMostrar = datos.telefonoPM || datos.telConductor || 'No registrado';
    const textoCopiar =
      'Banco: ' + (datos.banco || 'No registrado') + '\n' +
      'Cédula: ' + (datos.cedula || 'No registrada') + '\n' +
      'Teléfono: ' + telMostrar +
      (datos.montoBs ? '\nMonto: ' + datos.montoBs : '');

    caja.innerHTML =
      '<h3 style="margin:0 0 6px;font-size:18px;color:#0f172a;">📲 Pago Móvil del Conductor</h3>' +
      '<p style="margin:0 0 12px;font-size:12px;color:#64748b;">Realiza el pago y envía el capture por el chat o sube el comprobante.</p>' +
      '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin-bottom:14px;font-size:14px;line-height:1.7;">' +
      (datos.nombreConductor ? '<div><strong>Conductor:</strong> ' + datos.nombreConductor + '</div>' : '') +
      '<div><strong>Banco:</strong> ' + (datos.banco || 'No registrado en perfil') + '</div>' +
      '<div><strong>Cédula:</strong> ' + (datos.cedula || 'No registrada en perfil') + '</div>' +
      '<div><strong>Teléfono:</strong> ' + telMostrar + '</div>' +
      (datos.montoBs ? '<div><strong>Monto:</strong> <span style="color:#16a34a;font-weight:700;">' + datos.montoBs + '</span></div>' : '') +
      '</div>' +
      '<div style="display:flex;gap:8px;">' +
      '<button id="pm-btn-cerrar" type="button" style="flex:1;padding:11px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Cerrar</button>' +
      '<button id="pm-btn-copiar" type="button" style="flex:1;padding:11px;border-radius:12px;border:none;background:#16a34a;color:#fff;font-weight:700;">📋 Copiar datos</button>' +
      '</div>';

    caja.querySelector('#pm-btn-cerrar').onclick = () => overlay.remove();
    caja.querySelector('#pm-btn-copiar').onclick = () => {
      navigator.clipboard.writeText(textoCopiar).then(() => alert('Datos copiados.'));
    };
  }

  // =========================================================================
  // 4. INYECCIÓN LIVIANA DE BOTONES (PAGO MÓVIL, LLAMAR, MÉTODO DE PAGO)
  // =========================================================================
  let metodoElegidoUsuario = sessionStorage.getItem('taxigo_metodo_pago') || '';
  let temporizadorDebounce = null;

  function actualizarUI() {
    const texto = document.body.textContent || '';
    const botones = Array.from(document.querySelectorAll('button'));

    // Elimina cualquier botón viejo mal ubicado en "Tu cuenta"
    const filaCuentaVieja = document.getElementById('taxigo-fila-pm-cuenta');
    if (filaCuentaVieja) filaCuentaVieja.remove();
    const btnViejoPM = document.getElementById('taxigo-btn-ver-pm');
    if (btnViejoPM) btnViejoPM.remove();

    // A) Selector visible de Efectivo / Pago Móvil al pedir carrera
    const btnSolicitar = botones.find((b) => {
      const t = (b.textContent || '').toLowerCase();
      return (t.includes('solicitar') || t.includes('pedir viaje') || t.includes('pedir mototaxi')) && b.offsetParent !== null;
    });

    if (btnSolicitar && btnSolicitar.parentElement && !btnSolicitar.parentElement.querySelector('#taxigo-barra-pago-visible')) {
      const barra = document.createElement('div');
      barra.id = 'taxigo-barra-pago-visible';
      barra.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0;width:100%;';
      barra.innerHTML =
        '<button type="button" data-metodo="efectivo" style="padding:10px;border-radius:12px;border:2px solid #cbd5e1;background:#fff;color:#0f172a;font-weight:700;font-size:13px;">💵 Efectivo</button>' +
        '<button type="button" data-metodo="pagomovil" style="padding:10px;border-radius:12px;border:2px solid #cbd5e1;background:#fff;color:#0f172a;font-weight:700;font-size:13px;">📲 Pago Móvil</button>';

      const pintar = () => {
        barra.querySelectorAll('button').forEach((b) => {
          const on = b.dataset.metodo === metodoElegidoUsuario;
          b.style.borderColor = on ? '#16a34a' : '#cbd5e1';
          b.style.background = on ? '#dcfce7' : '#ffffff';
        });
      };

      barra.querySelectorAll('button').forEach((b) => {
        b.onclick = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          metodoElegidoUsuario = b.dataset.metodo;
          sessionStorage.setItem('taxigo_metodo_pago', metodoElegidoUsuario);
          pintar();
        };
      });

      pintar();
      btnSolicitar.parentElement.insertBefore(barra, btnSolicitar);

      btnSolicitar.addEventListener('click', (ev) => {
        if (!metodoElegidoUsuario) {
          ev.stopImmediatePropagation();
          ev.preventDefault();
          alert('Selecciona primero Efectivo o Pago Móvil.');
        }
      }, true);
    }

    // B) Viaje activo: Agrega botones "Pago Móvil" (pasajero) y "Llamar" (pasajero y conductor)
    const btnChat = botones.find((b) => (b.textContent || '').toLowerCase().trim().endsWith('chat') && b.offsetParent !== null);
    const enPantallaCuenta = texto.includes('Tu cuenta') && texto.includes('Cerrar sesión');

    if (btnChat && btnChat.parentElement && !enPantallaCuenta && !document.getElementById('taxigo-acciones-extra')) {
      const esVistaPasajero =
        texto.includes('Conductor en camino') ||
        texto.includes('En ruta hacia tu destino') ||
        texto.includes('Conductor ha llegado');

      // Precarga datos del conductor desde Firebase apenas aparece la tarjeta del viaje
      const datosIniciales = obtenerDatosViajeActual();
      if (esVistaPasajero) {
        buscarConductorEnFirebase(datosIniciales.driverId, datosIniciales.nombreConductor);
      }

      const barraExtra = document.createElement('div');
      barraExtra.id = 'taxigo-acciones-extra';
      barraExtra.style.cssText =
        'display:grid;grid-template-columns:' + (esVistaPasajero ? '1fr 1fr' : '1fr') + ';gap:8px;margin-bottom:8px;width:100%;';

      if (esVistaPasajero) {
        const btnPM = document.createElement('button');
        btnPM.type = 'button';
        btnPM.innerHTML = '📲 Pago Móvil';
        btnPM.style.cssText = 'padding:11px 8px;border-radius:14px;border:none;background:#16a34a;color:#fff;font-weight:700;font-size:13px;cursor:pointer;';
        btnPM.onclick = () => abrirModalPagoMovilPasajero();
        barraExtra.appendChild(btnPM);
      }

      const btnLlamar = document.createElement('button');
      btnLlamar.type = 'button';
      btnLlamar.innerHTML = '📞 Llamar';
      btnLlamar.style.cssText = 'padding:11px 8px;border-radius:14px;border:none;background:#0f172a;color:#ffffff;font-weight:700;font-size:13px;cursor:pointer;';
      btnLlamar.onclick = async () => {
        let d = obtenerDatosViajeActual();
        if (esVistaPasajero && !d.telConductor && !d.telefonoPM) {
          const fb = await buscarConductorEnFirebase(d.driverId, d.nombreConductor);
          if (fb) d.telConductor = fb.telefono;
        }
        if (esVistaPasajero) {
          realizarLlamada(d.telConductor || d.telefonoPM, 'conductor');
        } else {
          realizarLlamada(d.telPasajero, 'pasajero');
        }
      };
      barraExtra.appendChild(btnLlamar);

      const contenedorBotones = btnChat.parentElement;
      contenedorBotones.parentElement.insertBefore(barraExtra, contenedorBotones);
    }

    // C) Cancelación directa sin motivo si no hay botón Chat (ningún conductor aceptó)
    if (!btnChat) {
      const btnConfirmarCancel = botones.find(
        (b) => (b.textContent || '').toLowerCase().includes('confirmar cancelación') && b.offsetParent !== null
      );
      if (btnConfirmarCancel && !btnConfirmarCancel.dataset.autoCancelado) {
        const modal = btnConfirmarCancel.closest('div');
        const txtArea = modal && modal.parentElement ? modal.parentElement.querySelector('textarea') : null;
        if (txtArea && !txtArea.value.trim()) {
          txtArea.value = 'Cancelado antes de asignación';
          txtArea.dispatchEvent(new Event('input', { bubbles: true }));
        }
        btnConfirmarCancel.dataset.autoCancelado = '1';
        btnConfirmarCancel.click();
      }
    }
  }

  const observador = new MutationObserver(() => {
    if (temporizadorDebounce) return;
    temporizadorDebounce = setTimeout(() => {
      temporizadorDebounce = null;
      actualizarUI();
    }, 250);
  });

  observador.observe(document.body, { childList: true, subtree: true });
  actualizarUI();
})();
