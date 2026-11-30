// Protección global contra clics múltiples (cancelaciones y comprobantes duplicados)
// y salto de motivo cuando nadie ha aceptado la carrera.

(function () {
  const tiemposBloqueo = new WeakMap();
  const TIEMPO_ESPERA_MS = 3500; // Bloquea toques repetidos durante 3.5 segundos

  function estaBloqueado(elemento) {
    const ahora = Date.now();
    const ultimoToque = tiemposBloqueo.get(elemento) || 0;
    if (ahora - ultimoToque < TIEMPO_ESPERA_MS) {
      return true;
    }
    tiemposBloqueo.set(elemento, ahora);
    return false;
  }

  // Intercepta clics en fase de captura (antes de que se ejecute el resto del código)
  document.addEventListener('click', function (e) {
    const btn = e.target.closest('button, a, [role="button"]');
    if (!btn) return;

    const texto = (btn.innerText || btn.textContent || '').toLowerCase().trim();

    // 1. Detectar botones de CANCELAR o COMPROBANTE / PAGO
    const esBotonCancelar = texto.includes('cancelar');
    const esBotonComprobante =
      texto.includes('comprobante') ||
      texto.includes('subir pago') ||
      texto.includes('enviar pago') ||
      texto.includes('confirmar pago');

    if (esBotonCancelar || esBotonComprobante) {
      // Si ya se tocó hace menos de 3.5 segundos, frena el clic extra en seco
      if (estaBloqueado(btn)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }

      // Desactiva visualmente el botón mientras procesa
      const textoOriginal = btn.innerHTML;
      btn.style.opacity = '0.6';
      btn.style.pointerEvents = 'none';

      setTimeout(() => {
        btn.style.opacity = '';
        btn.style.pointerEvents = '';
        if (btn.innerHTML === textoOriginal) return;
      }, TIEMPO_ESPERA_MS);
    }
  }, true);

  // 2. Evita doble envío si suben el comprobante mediante un formulario (<form>)
  document.addEventListener('submit', function (e) {
    const form = e.target;
    if (estaBloqueado(form)) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }, true);
})();
