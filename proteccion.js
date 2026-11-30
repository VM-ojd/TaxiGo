(function () {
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
  // 2. OBTENER DATOS DEL VIAJE ACTIVO (CONDUCTOR Y PASAJERO)
  // =========================================================================
  const STORAGE_KEY_PM = 'taxigo_datos_pagomovil_conductor';

  function obtenerDatosViajeActivo() {
    let info = {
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

    try {
      if (window.appState && Array.isArray(window.appState.trips)) {
        const activo = window.appState.trips.find(
          (t) => t.status && !['completed', 'cancelled', 'finalizado', 'cancelado'].includes(String(t.status).toLowerCase())
        );
        if (activo) {
          info.nombreConductor = activo.driverName || activo.conductorNombre || '';
          info.telConductor = activo.driverPhone || activo.conductorTelefono || activo.driverTel || '';
          info.telPasajero = activo.passengerPhone || activo.pasajeroTelefono || activo.userPhone || activo.phone || '';

          const pm = activo.driverPagoMovil || activo.pagoMovilConductor;
          if (pm) {
            info.banco = pm.banco || '';
            info.cedula = pm.cedula || '';
            info.telefonoPM = pm.telefono || '';
          }
        }
      }

      const guardados = JSON.parse(localStorage.getItem(STORAGE_KEY_PM) || 'null');
      if (guardados) {
        info.banco = info.banco || guardados.banco || '';
        info.cedula = info.cedula || guardados.cedula || '';
        info.telefonoPM = info.telefonoPM || guardados.telefono || '';
        info.telConductor = info.telConductor || guardados.telefono || '';
      }
    } catch (_) {}

    return info;
  }

  function realizarLlamada(telefono, rolDestino) {
    const limpio = String(telefono || '').replace(/[^\d+]/g, '');
    if (!limpio) {
      alert('El teléfono del ' + rolDestino + ' aún no está disponible en esta carrera. Puedes escribirle por el Chat.');
      return;
    }
    window.location.href = 'tel:' + limpio;
  }

  // =========================================================================
  // 3. MODAL DE PAGO MÓVIL (CONFIGURAR CONDUCTOR / VER PASAJERO)
  // =========================================================================
  function abrirModalDatosPM(modo) {
    const existente = document.getElementById('taxigo-modal-pm');
    if (existente) existente.remove();

    const datos = obtenerDatosViajeActivo();
    const overlay = document.createElement('div');
    overlay.id = 'taxigo-modal-pm';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.65);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';

    const caja = document.createElement('div');
    caja.style.cssText = 'background:#fff;border-radius:20px;padding:20px;width:100%;max-width:380px;font-family:sans-serif;box-shadow:0 20px 25px -5px rgba(0,0,0,0.2);';

    if (modo === 'conductor') {
      caja.innerHTML =
        '<h3 style="margin:0 0 6px;font-size:18px;color:#0f172a;">📲 Mis Datos de Pago Móvil</h3>' +
        '<p style="margin:0 0 14px;font-size:12px;color:#64748b;">Datos para cobrar carreras por Pago Móvil.</p>' +
        '<input id="pm-inp-banco" type="text" placeholder="Banco (Ej: Venezuela 0102)" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:10px;box-sizing:border-box;">' +
        '<input id="pm-inp-cedula" type="text" placeholder="Cédula o RIF (Ej: V-12345678)" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:10px;box-sizing:border-box;">' +
        '<input id="pm-inp-telefono" type="tel" placeholder="Teléfono (Ej: 04141234567)" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:16px;box-sizing:border-box;">' +
        '<div style="display:flex;gap:8px;">' +
        '<button id="pm-btn-cerrar" type="button" style="flex:1;padding:11px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Cerrar</button>' +
        '<button id="pm-btn-guardar" type="button" style="flex:1;padding:11px;border-radius:12px;border:none;background:#16a34a;color:#fff;font-weight:700;">Guardar</button>' +
        '</div>';

      overlay.appendChild(caja);
      document.body.appendChild(overlay);

      caja.querySelector('#pm-inp-banco').value = datos.banco;
      caja.querySelector('#pm-inp-cedula').value = datos.cedula;
      caja.querySelector('#pm-inp-telefono').value = datos.telefonoPM;

      caja.querySelector('#pm-btn-cerrar').onclick = () => overlay.remove();
      caja.querySelector('#pm-btn-guardar').onclick = () => {
        const nuevos = {
          banco: caja.querySelector('#pm-inp-banco').value.trim(),
          cedula: caja.querySelector('#pm-inp-cedula').value.trim(),
          telefono: caja.querySelector('#pm-inp-telefono').value.trim()
        };
        if (!nuevos.banco || !nuevos.cedula || !nuevos.telefono) {
          alert('Completa Banco, Cédula y Teléfono.');
          return;
        }
        localStorage.setItem(STORAGE_KEY_PM, JSON.stringify(nuevos));
        if (window.appState && window.appState.currentUser) {
          window.appState.currentUser.pagoMovil = nuevos;
        }
        alert('Datos guardados.');
        overlay.remove();
      };
    } else {
      const telMostrar = datos.telefonoPM || datos.telConductor || 'Pendiente por registrar';
      const textoCopiar =
        'Banco: ' + (datos.banco || 'Consultar por chat') + '\n' +
        'Cédula: ' + (datos.cedula || 'Consultar por chat') + '\n' +
        'Teléfono: ' + telMostrar +
        (datos.montoBs ? '\nMonto: ' + datos.montoBs : '');

      caja.innerHTML =
        '<h3 style="margin:0 0 6px;font-size:18px;color:#0f172a;">📲 Pago Móvil del Conductor</h3>' +
        '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin:12px 0;font-size:14px;line-height:1.7;">' +
        (datos.nombreConductor ? '<div><strong>Conductor:</strong> ' + datos.nombreConductor + '</div>' : '') +
        '<div><strong>Banco:</strong> ' + (datos.banco || 'Pendiente por registrar') + '</div>' +
        '<div><strong>Cédula:</strong> ' + (datos.cedula || 'Pendiente por registrar') + '</div>' +
        '<div><strong>Teléfono:</strong> ' + telMostrar + '</div>' +
        (datos.montoBs ? '<div><strong>Monto:</strong> <span style="color:#16a34a;font-weight:700;">' + datos.montoBs + '</span></div>' : '') +
        '</div>' +
        '<div style="display:flex;gap:8px;">' +
        '<button id="pm-btn-cerrar" type="button" style="flex:1;padding:11px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Cerrar</button>' +
        '<button id="pm-btn-copiar" type="button" style="flex:1;padding:11px;border-radius:12px;border:none;background:#16a34a;color:#fff;font-weight:700;">📋 Copiar datos</button>' +
        '</div>';

      overlay.appendChild(caja);
      document.body.appendChild(overlay);

      caja.querySelector('#pm-btn-cerrar').onclick = () => overlay.remove();
      caja.querySelector('#pm-btn-copiar').onclick = () => {
        navigator.clipboard.writeText(textoCopiar).then(() => alert('Datos copiados.'));
      };
    }
  }

  // =========================================================================
  // 4. ACTUALIZACIÓN INTELIGENTE DE BOTONES (SIN BUCLE PESADO)
  // =========================================================================
  let metodoElegidoUsuario = sessionStorage.getItem('taxigo_metodo_pago') || '';
  let temporizadorDebounce = null;

  function actualizarUI() {
    const texto = document.body.textContent || '';
    const botones = Array.from(document.querySelectorAll('button'));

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

      const barraExtra = document.createElement('div');
      barraExtra.id = 'taxigo-acciones-extra';
      barraExtra.style.cssText =
        'display:grid;grid-template-columns:' + (esVistaPasajero ? '1fr 1fr' : '1fr') + ';gap:8px;margin-bottom:8px;width:100%;';

      if (esVistaPasajero) {
        const btnPM = document.createElement('button');
        btnPM.type = 'button';
        btnPM.innerHTML = '📲 Pago Móvil';
        btnPM.style.cssText = 'padding:11px 8px;border-radius:14px;border:none;background:#16a34a;color:#fff;font-weight:700;font-size:13px;cursor:pointer;';
        btnPM.onclick = () => abrirModalDatosPM('pasajero');
        barraExtra.appendChild(btnPM);
      }

      const btnLlamar = document.createElement('button');
      btnLlamar.type = 'button';
      btnLlamar.innerHTML = '📞 Llamar';
      btnLlamar.style.cssText = 'padding:11px 8px;border-radius:14px;border:none;background:#0f172a;color:#ffffff;font-weight:700;font-size:13px;cursor:pointer;';
      btnLlamar.onclick = () => {
        const datos = obtenerDatosViajeActivo();
        if (esVistaPasajero) {
          realizarLlamada(datos.telConductor || datos.telefonoPM, 'conductor');
        } else {
          realizarLlamada(datos.telPasajero, 'pasajero');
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

    // D) Fila de Pago Móvil SOLO en "Tu cuenta" del Conductor
    const esCuentaConductor = texto.includes('Tu cuenta') && texto.includes('(Conductor)') && !texto.includes('(Pasajero)');
    const filaVieja = document.getElementById('taxigo-fila-pm-cuenta');

    if (!esCuentaConductor && filaVieja) {
      filaVieja.remove();
    } else if (esCuentaConductor && !filaVieja) {
      const elPerfil = Array.from(document.querySelectorAll('div, button')).find(
        (el) => (el.textContent || '').includes('Perfil y datos personales') && el.children.length > 0 && el.offsetHeight < 110
      );
      if (elPerfil && elPerfil.parentElement) {
        const filaPM = document.createElement('div');
        filaPM.id = 'taxigo-fila-pm-cuenta';
        filaPM.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-top:1px solid #f1f5f9;cursor:pointer;';
        filaPM.innerHTML =
          '<div style="display:flex;align-items:center;gap:12px;">' +
          '<span style="font-size:20px;">📲</span>' +
          '<div><div style="font-weight:700;font-size:14px;color:#0f172a;">Mis datos de Pago Móvil</div>' +
          '<div style="font-size:12px;color:#64748b;">Banco, cédula y teléfono para cobrar carreras</div></div></div>' +
          '<span style="color:#94a3b8;font-weight:700;">›</span>';
        filaPM.onclick = (e) => {
          e.stopPropagation();
          abrirModalDatosPM('conductor');
        };
        elPerfil.parentElement.insertBefore(filaPM, elPerfil.nextSibling);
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
