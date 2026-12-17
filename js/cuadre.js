// Cuadre del cierre de un pedido: cuánto se cobró en efectivo y por
// transferencia, y de dónde sale el dinero para recuperar lo gastado en Temu.
// También cuánto se ha pagado de cada producto y cómo se reparte un cobro.
// Sin Firebase ni pantalla, para usarlo igual al guardar y al mostrar.

function redondear(valor) {
  return Math.round(valor * 100) / 100;
}

// ---------- Cuánto se ha pagado de cada producto ----------
// Un producto pagado con un cobro guarda cuánto llegó de cada forma
// (pagoTransferencia y pagoEfectivo). Los pagados sin cobro (antes de
// existir los cobros, o marcados al registrarlos) solo tienen pagado y
// metodoPago: valen completos en esa forma. Los de antes de existir la
// forma de pago cuentan como efectivo.
function tieneMontos(l) {
  return l.pagoTransferencia != null || l.pagoEfectivo != null;
}

export function pagosLinea(l) {
  if (tieneMontos(l)) {
    return { transferencia: Number(l.pagoTransferencia) || 0, efectivo: Number(l.pagoEfectivo) || 0 };
  }
  if (!l.pagado) return { transferencia: 0, efectivo: 0 };
  const total = Number(l.precioCobrado) || 0;
  return l.metodoPago === "transferencia"
    ? { transferencia: total, efectivo: 0 }
    : { transferencia: 0, efectivo: total };
}

export function pagadoLinea(l) {
  const p = pagosLinea(l);
  return redondear(p.transferencia + p.efectivo);
}

export function pendienteLinea(l) {
  if (l.esPersonal) return 0;
  if (!tieneMontos(l) && l.pagado) return 0;
  return Math.max(0, redondear((Number(l.precioCobrado) || 0) - pagadoLinea(l)));
}

// Pagado sin cobro: se puede anular desde la ficha del cliente.
export function esPagoDirecto(l) {
  return !l.esPersonal && !!l.pagado && !tieneMontos(l);
}

export function tienePagosDeCobro(l) {
  return tieneMontos(l) && pagadoLinea(l) > 0;
}

// Campos que se guardan en un producto al aplicarle o quitarle dinero.
export function camposDePago(l, transferencia, efectivo) {
  const t = redondear(Math.max(0, transferencia));
  const e = redondear(Math.max(0, efectivo));
  const pagado = t + e > 0 && t + e >= (Number(l.precioCobrado) || 0) - 0.004;
  return {
    pagoTransferencia: t,
    pagoEfectivo: e,
    pagado,
    metodoPago: pagado ? (e === 0 ? "transferencia" : t === 0 ? "efectivo" : "mixto") : null
  };
}

const moneda = v => "$" + (Number(v) || 0).toFixed(2);

// Etiqueta del estado de pago: mismos nombres y colores en todas las pantallas.
export function etiquetaPago(l) {
  const { transferencia, efectivo } = pagosLinea(l);
  const pendiente = pendienteLinea(l);
  if (pendiente > 0) {
    return transferencia + efectivo > 0
      ? { texto: "Parcial", corto: "Parcial", clase: "parcial",
          detalle: `Pagado ${moneda(transferencia + efectivo)} · falta ${moneda(pendiente)}` }
      : { texto: "Pendiente", corto: "Pendiente", clase: "pendiente", detalle: "" };
  }
  if (transferencia > 0 && efectivo > 0) {
    return { texto: "Pagado", corto: "Pagado", clase: "pagado mixto",
      detalle: `${moneda(transferencia)} transferencia · ${moneda(efectivo)} efectivo` };
  }
  return transferencia > 0
    ? { texto: "Transferencia", corto: "Transf.", clase: "pagado transferencia", detalle: "" }
    : { texto: "Efectivo", corto: "Efectivo", clase: "pagado", detalle: "" };
}

// ---------- Repartir un cobro ----------
// pendientes: [{ id, pendiente }] en el orden en que se pagan (lo más
// antiguo primero). Se usa primero la transferencia y después el efectivo.
// Devuelve cuánto va a cada producto y lo que sobra de cada forma.
export function repartirCobro(pendientes, fondos) {
  let t = redondear(Math.max(0, Number(fondos.transferencia) || 0));
  let e = redondear(Math.max(0, Number(fondos.efectivo) || 0));
  const aplicaciones = [];
  for (const p of pendientes) {
    if (t <= 0 && e <= 0) break;
    let falta = redondear(p.pendiente);
    if (falta <= 0) continue;
    const deT = Math.min(t, falta);
    t = redondear(t - deT);
    falta = redondear(falta - deT);
    const deE = Math.min(e, falta);
    e = redondear(e - deE);
    if (deT > 0 || deE > 0) aplicaciones.push({ id: p.id, transferencia: redondear(deT), efectivo: redondear(deE) });
  }
  return { aplicaciones, sobra: { transferencia: t, efectivo: e } };
}

// ---------- Cuadre del cierre ----------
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
    const pagos = pagosLinea(l);
    transferencia += pagos.transferencia;
    efectivo += pagos.efectivo;
    pendiente += pendienteLinea(l);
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
