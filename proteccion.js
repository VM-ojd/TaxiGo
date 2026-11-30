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
    if (!btn) return;
    if (btn.dataset.autoCancelado === '1') return;

    const texto = (btn.innerText || btn.textContent || '').toLowerCase().trim();
    const esCancelar = texto.includes('cancelar') || texto.includes('confirmar cancelación');
    const esComprobante =
      texto.includes('comprobante') ||
      texto.includes('subir pago') ||
      texto.includes('enviar pago') ||
      texto.includes('confirmar pago');

    if (esCancelar || esComprobante) {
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

  document.addEventListener('submit', function (e) {
    if (estaBloqueado(e.target)) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }, true);

  // =========================================================================
  // 2. CANCELAR SIN MOTIVO SI NINGÚN CONDUCTOR HA ACEPTADO LA CARRERA
  // =========================================================================
  function hayConductorAsignado() {
    const textoPantalla = document.body.innerText.toLowerCase();
    const tieneBotonChat = Array.from(document.querySelectorAll('button')).some(
      (b) => (b.innerText || '').toLowerCase().includes('chat') && b.offsetParent !== null
    );
    return (
      tieneBotonChat ||
      textoPantalla.includes('conductor en camino') ||
      textoPantalla.includes('en ruta hacia tu destino') ||
      textoPantalla.includes('conductor ha llegado') ||
      textoPantalla.includes('en curso')
    );
  }

  function procesarCancelacionDirecta() {
    // Si ya hay conductor asignado, SÍ dejamos que el usuario elija motivo
    if (hayConductorAsignado()) return;

    // Busca el modal "Motivo de Cancelación" visible
    const tituloMotivo = Array.from(document.querySelectorAll('h1, h2, h3, h4, div, span, p')).find(
      (el) => (el.innerText || '').trim().toLowerCase() === 'motivo de cancelación' && el.offsetParent !== null
    );
    if (!tituloMotivo) return;

    const modal = tituloMotivo.closest('div[class*="fixed"], div[class*="modal"], div[role="dialog"]') || tituloMotivo.parentElement.parentElement;
    if (!modal) return;

    // Rellena o selecciona la opción por defecto si está vacía
    const textarea = modal.querySelector('textarea, input[type="text"]');
    if (textarea && !textarea.value.trim()) {
      textarea.value = 'Cancelado antes de asignación';
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }

    const btnConfirmar = Array.from(modal.querySelectorAll('button')).find(
      (b) => (b.innerText || '').toLowerCase().includes('confirmar cancelación') && b.offsetParent !== null
    );

    if (btnConfirmar && !btnConfirmar.dataset.autoCancelado) {
      btnConfirmar.dataset.autoCancelado = '1';
      btnConfirmar.click();
    }
  }

  // =========================================================================
  // 3. SELECTOR OBLIGATORIO Y VISIBLE DE MÉTODO DE PAGO (EFECTIVO / PAGO MÓVIL)
  // =========================================================================
  let metodoElegidoUsuario = sessionStorage.getItem('taxigo_metodo_pago') || '';

  function sincronizarSelectorOriginal(metodo) {
    const selects = document.querySelectorAll('select');
    selects.forEach((sel) => {
      Array.from(sel.options).forEach((opt, idx) => {
        const t = opt.text.toLowerCase();
        if (metodo === 'pagomovil' && (t.includes('pago') || t.includes('móvil') || t.includes('movil'))) {
          sel.selectedIndex = idx;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (metodo === 'efectivo' && t.includes('efectivo')) {
          sel.selectedIndex = idx;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
    });

    const controles = document.querySelectorAll('input[type="radio"], button, [role="button"], label');
    controles.forEach((el) => {
      if (el.closest('#taxigo-barra-pago-visible')) return;
      const t = (el.innerText || el.value || '').toLowerCase().trim();
      if (metodo === 'pagomovil' && (t === 'pago móvil' || t === 'pago movil' || t.includes('pago móvil'))) {
        el.click();
      } else if (metodo === 'efectivo' && (t === 'efectivo' || t.includes('efectivo'))) {
        el.click();
      }
    });
  }

  function inyectarBarraMetodoPago() {
    const botonesSolicitar = Array.from(document.querySelectorAll('button')).filter((b) => {
      const t = (b.innerText || '').toLowerCase();
      return (t.includes('solicitar') || t.includes('pedir viaje') || t.includes('pedir mototaxi') || t.includes('confirmar viaje')) && b.offsetParent !== null;
    });

    botonesSolicitar.forEach((btnSolicitar) => {
      const contenedor = btnSolicitar.parentElement;
      if (!contenedor || contenedor.querySelector('#taxigo-barra-pago-visible')) return;

      const barra = document.createElement('div');
      barra.id = 'taxigo-barra-pago-visible';
      barra.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0;width:100%;';

      barra.innerHTML =
        '<button type="button" data-metodo="efectivo" style="padding:10px;border-radius:12px;border:2px solid #cbd5e1;background:#ffffff;color:#0f172a;font-weight:700;font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;">💵 Efectivo</button>' +
        '<button type="button" data-metodo="pagomovil" style="padding:10px;border-radius:12px;border:2px solid #cbd5e1;background:#ffffff;color:#0f172a;font-weight:700;font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;">📲 Pago Móvil</button>';

      function actualizarEstiloBotones() {
        barra.querySelectorAll('button').forEach((b) => {
          const activo = b.dataset.metodo === metodoElegidoUsuario;
          b.style.borderColor = activo ? '#16a34a' : '#cbd5e1';
          b.style.background = activo ? '#dcfce7' : '#ffffff';
          b.style.color = activo ? '#14532d' : '#0f172a';
        });
      }

      barra.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          metodoElegidoUsuario = b.dataset.metodo;
          sessionStorage.setItem('taxigo_metodo_pago', metodoElegidoUsuario);
          actualizarEstiloBotones();
          sincronizarSelectorOriginal(metodoElegidoUsuario);
        });
      });

      actualizarEstiloBotones();
      contenedor.insertBefore(barra, btnSolicitar);

      btnSolicitar.addEventListener('click', (ev) => {
        if (!metodoElegidoUsuario) {
          ev.stopImmediatePropagation();
          ev.preventDefault();
          barra.style.outline = '2px solid #ef4444';
          barra.style.borderRadius = '14px';
          alert('Por favor selecciona primero si vas a pagar en Efectivo o Pago Móvil.');
        } else {
          sincronizarSelectorOriginal(metodoElegidoUsuario);
        }
      }, true);
    });
  }

  // =========================================================================
  // 4. DATOS DE PAGO MÓVIL (EN "TU CUENTA" DEL CONDUCTOR Y EN VIAJE PASAJERO)
  // =========================================================================
  const STORAGE_KEY_PM = 'taxigo_datos_pagomovil_conductor';

  function obtenerDatosPM() {
    try {
      if (window.appState && Array.isArray(window.appState.trips)) {
        const activo = window.appState.trips.find((t) => t.driverPagoMovil || t.pagoMovilConductor);
        if (activo) return activo.driverPagoMovil || activo.pagoMovilConductor;
      }
      return JSON.parse(localStorage.getItem(STORAGE_KEY_PM) || 'null');
    } catch (_) {
      return null;
    }
  }

  function abrirModalDatosPM(modo) {
    const existente = document.getElementById('taxigo-modal-pm');
    if (existente) existente.remove();

    const datos = obtenerDatosPM() || { banco: '', cedula: '', telefono: '' };
    const overlay = document.createElement('div');
    overlay.id = 'taxigo-modal-pm';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.65);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';

    const caja = document.createElement('div');
    caja.style.cssText = 'background:#fff;border-radius:20px;padding:20px;width:100%;max-width:380px;font-family:sans-serif;box-shadow:0 20px 25px -5px rgba(0,0,0,0.2);';

    if (modo === 'conductor') {
      caja.innerHTML =
        '<h3 style="margin:0 0 6px;font-size:18px;color:#0f172a;">📲 Mis Datos de Pago Móvil</h3>' +
        '<p style="margin:0 0 14px;font-size:12px;color:#64748b;">Estos datos se mostrarán al pasajero cuando aceptes una carrera por Pago Móvil.</p>' +
        '<label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Banco</label>' +
        '<input id="pm-inp-banco" type="text" placeholder="Ej: Banco de Venezuela (0102)" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:10px;box-sizing:border-box;">' +
        '<label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Cédula o RIF</label>' +
        '<input id="pm-inp-cedula" type="text" placeholder="Ej: V-12345678" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:10px;box-sizing:border-box;">' +
        '<label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Teléfono Pago Móvil</label>' +
        '<input id="pm-inp-telefono" type="tel" placeholder="Ej: 04141234567" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:10px;margin-bottom:16px;box-sizing:border-box;">' +
        '<div style="display:flex;gap:8px;">' +
        '<button id="pm-btn-cerrar" type="button" style="flex:1;padding:11px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Cerrar</button>' +
        '<button id="pm-btn-guardar" type="button" style="flex:1;padding:11px;border-radius:12px;border:none;background:#16a34a;color:#fff;font-weight:700;">Guardar</button>' +
        '</div>';

      overlay.appendChild(caja);
      document.body.appendChild(overlay);

      caja.querySelector('#pm-inp-banco').value = datos.banco || '';
      caja.querySelector('#pm-inp-cedula').value = datos.cedula || '';
      caja.querySelector('#pm-inp-telefono').value = datos.telefono || '';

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
        alert('Datos de Pago Móvil guardados correctamente.');
        overlay.remove();
      };
    } else {
      const textoCopiar =
        'Banco: ' + (datos.banco || 'No registrado') + '\n' +
        'Cédula: ' + (datos.cedula || 'No registrada') + '\n' +
        'Teléfono: ' + (datos.telefono || 'No registrado');

      caja.innerHTML =
        '<h3 style="margin:0 0 6px;font-size:18px;color:#0f172a;">📲 Pago Móvil del Conductor</h3>' +
        '<p style="margin:0 0 14px;font-size:12px;color:#64748b;">Realiza el pago y envía el capture por el chat o sube el comprobante.</p>' +
        '<div id="pm-info-box" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin-bottom:14px;font-size:14px;line-height:1.6;"></div>' +
        '<div style="display:flex;gap:8px;">' +
        '<button id="pm-btn-cerrar" type="button" style="flex:1;padding:11px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;">Cerrar</button>' +
        '<button id="pm-btn-copiar" type="button" style="flex:1;padding:11px;border-radius:12px;border:none;background:#16a34a;color:#fff;font-weight:700;">📋 Copiar datos</button>' +
        '</div>';

      const infoBox = caja.querySelector('#pm-info-box');
      infoBox.innerHTML =
        '<div><strong>Banco:</strong> ' + (datos.banco || 'Pendiente por registrar') + '</div>' +
        '<div><strong>Cédula:</strong> ' + (datos.cedula || 'Pendiente por registrar') + '</div>' +
        '<div><strong>Teléfono:</strong> ' + (datos.telefono || 'Pendiente por registrar') + '</div>';

      overlay.appendChild(caja);
      document.body.appendChild(overlay);

      caja.querySelector('#pm-btn-cerrar').onclick = () => overlay.remove();
      caja.querySelector('#pm-btn-copiar').onclick = () => {
        navigator.clipboard.writeText(textoCopiar).then(() => {
          alert('Datos copiados al portapapeles.');
        });
      };
    }
  }

  function inyectarBotonesPagoMovil() {
    const textoPantalla = document.body.innerText.toLowerCase();

    if (hayConductorAsignado()) {
      const btnChat = Array.from(document.querySelectorAll('button')).find(
        (b) => (b.innerText || '').toLowerCase().includes('chat') && b.offsetParent !== null
      );
      if (btnChat && btnChat.parentElement && !document.getElementById('taxigo-btn-ver-pm')) {
        const btnPM = document.createElement('button');
        btnPM.id = 'taxigo-btn-ver-pm';
        btnPM.type = 'button';
        btnPM.innerHTML = '📲 Datos Pago Móvil';
        btnPM.style.cssText = 'display:block;width:100%;padding:12px;margin-bottom:10px;border-radius:14px;border:none;background:#16a34a;color:#ffffff;font-weight:700;font-size:14px;cursor:pointer;box-shadow:0 4px 10px rgba(22,163,74,0.25);';
        btnPM.onclick = () => abrirModalDatosPM('pasajero');
        const filaBotones = btnChat.parentElement;
        filaBotones.parentElement.insertBefore(btnPM, filaBotones);
      }
    }

    const esCuentaConductor =
      textoPantalla.includes('cambiar a pasajero') ||
      textoPantalla.includes('pagos y comisión') ||
      textoPantalla.includes('(conductor)');

    if (esCuentaConductor && !document.getElementById('taxigo-fila-pm-cuenta')) {
      const elPerfil = Array.from(document.querySelectorAll('div, button, a')).find(
        (el) => (el.innerText || '').includes('Perfil y datos personales') && el.children.length > 0 && el.offsetHeight < 110
      );

      if (elPerfil && elPerfil.parentElement) {
        const filaPM = document.createElement('div');
        filaPM.id = 'taxigo-fila-pm-cuenta';
        filaPM.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-top:1px solid #f1f5f9;cursor:pointer;';
        filaPM.innerHTML =
          '<div style="display:flex;align-items:center;gap:12px;">' +
          '<span style="font-size:20px;">📲</span>' +
          '<div>' +
          '<div style="font-weight:700;font-size:14px;color:#0f172a;">Mis datos de Pago Móvil</div>' +
          '<div style="font-size:12px;color:#64748b;">Banco, cédula y teléfono para cobrar carreras</div>' +
          '</div>' +
          '</div>' +
          '<span style="color:#94a3b8;font-weight:700;">›</span>';

        filaPM.onclick = (e) => {
          e.stopPropagation();
          abrirModalDatosPM('conductor');
        };
        elPerfil.parentElement.insertBefore(filaPM, elPerfil.nextSibling);
      }
    }
  }

  setInterval(() => {
    procesarCancelacionDirecta();
    inyectarBarraMetodoPago();
    inyectarBotonesPagoMovil();
  }, 400);
})();
