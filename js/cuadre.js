// Cuadre del cierre de un pedido: cuánto se cobró en efectivo y por
// transferencia, y de dónde sale el dinero para recuperar lo gastado en Temu.
// Sin Firebase ni pantalla, para usarlo igual al guardar y al mostrar.

// Las líneas pagadas antes de existir la forma de pago se toman como efectivo.
export function metodoPagoLinea(l) {
  if (!l.pagado) return null;
  return l.metodoPago === "transferencia" ? "transferencia" : "efectivo";
}

function redondear(valor) {
  return Math.round(valor * 100) / 100;
}

// Lo gastado en Temu se recupera primero con lo que ya llegó por
// transferencia, después con el efectivo y, si no alcanza, con lo pendiente.
// Lo que sobra de cada parte es la ganancia, y así se sabe dónde está.
export function calcularCuadre(lineas, totalGastadoTemu) {
  let efectivo = 0, transferencia = 0, pendiente = 0, costoPersonal = 0;

  for (const l of lineas) {
    if (l.esPersonal) {
      costoPersonal += Number(l.costoTemuPersonal) || 0;
      continue;
    }
    const monto = Number(l.precioCobrado) || 0;
    const metodo = metodoPagoLinea(l);
    if (metodo === "transferencia") transferencia += monto;
    else if (metodo === "efectivo") efectivo += monto;
    else pendiente += monto;
  }

  const totalCobrado = efectivo + transferencia + pendiente;
  const costoReventa = (Number(totalGastadoTemu) || 0) - costoPersonal;

  const recuperaTransferencia = Math.max(0, Math.min(transferencia, costoReventa));
  const recuperaEfectivo = Math.max(0, Math.min(efectivo, costoReventa - recuperaTransferencia));
  const faltaRecuperar = Math.max(0, costoReventa - recuperaTransferencia - recuperaEfectivo);

  return {
    efectivo: redondear(efectivo),
    transferencia: redondear(transferencia),
    pendiente: redondear(pendiente),
    totalCobrado: redondear(totalCobrado),
    costoPersonal: redondear(costoPersonal),
    costoReventa: redondear(costoReventa),
    ganancia: redondear(totalCobrado - costoReventa),
    recuperaTransferencia: redondear(recuperaTransferencia),
    recuperaEfectivo: redondear(recuperaEfectivo),
    faltaRecuperar: redondear(faltaRecuperar),
    // Dónde queda la ganancia (si el pedido dio pérdida, todo esto es 0).
    gananciaEnCuenta: redondear(transferencia - recuperaTransferencia),
    gananciaEnEfectivo: redondear(efectivo - recuperaEfectivo),
    gananciaPendiente: redondear(Math.max(0, pendiente - faltaRecuperar))
  };
}
