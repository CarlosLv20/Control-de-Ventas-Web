// Movimientos del Fondo: dónde está el dinero (efectivo o cuenta del banco),
// saldos y cómo se muestra cada movimiento. Lo usan Fondo y Resumen.
//
// tipo: 'ganancia' | 'gasto' | 'retiro' | 'aporte' | 'traspaso'
// cuenta: 'efectivo' | 'banco'. En un traspaso es a dónde llegó el dinero.
// Los movimientos de antes de separar el Fondo no tienen cuenta: son efectivo.

export const NOMBRE_CUENTA = { efectivo: "Efectivo", banco: "Banco" };

export function cuentaMovimiento(m) {
  return m.cuenta === "banco" ? "banco" : "efectivo";
}

export function otraCuenta(cuenta) {
  return cuenta === "banco" ? "efectivo" : "banco";
}

export function esSalida(m) {
  return m.tipo === "gasto" || m.tipo === "retiro";
}

export function etiquetaTipo(tipo) {
  const mapa = { ganancia: "Ganancia", gasto: "Gasto", retiro: "Retiro", aporte: "Aporte", traspaso: "Traspaso" };
  return mapa[tipo] || tipo;
}

// Cuánto cambia una cuenta con este movimiento (+ entra, − sale).
// Sin cuenta (todas): un traspaso no cambia el total, vale 0.
export function efectoEnCuenta(m, cuenta = null) {
  const monto = Number(m.monto) || 0;
  const donde = cuentaMovimiento(m);
  if (m.tipo === "traspaso") {
    if (!cuenta) return 0;
    return donde === cuenta ? monto : -monto;
  }
  if (cuenta && donde !== cuenta) return 0;
  return esSalida(m) ? -monto : monto;
}

// Texto de dónde está el dinero: "Banco" o "Efectivo → Banco" en un traspaso.
export function textoCuenta(m) {
  const cuenta = cuentaMovimiento(m);
  return m.tipo === "traspaso"
    ? `${NOMBRE_CUENTA[otraCuenta(cuenta)]} → ${NOMBRE_CUENTA[cuenta]}`
    : NOMBRE_CUENTA[cuenta];
}

export function calcularSaldos(movimientos) {
  const saldos = { efectivo: 0, banco: 0 };
  for (const m of movimientos) {
    const monto = Number(m.monto) || 0;
    const cuenta = cuentaMovimiento(m);
    if (m.tipo === "traspaso") {
      saldos[cuenta] += monto;
      saldos[otraCuenta(cuenta)] -= monto;
    } else {
      saldos[cuenta] += esSalida(m) ? -monto : monto;
    }
  }
  const redondear = v => Math.round(v * 100) / 100;
  return {
    efectivo: redondear(saldos.efectivo),
    banco: redondear(saldos.banco),
    total: redondear(saldos.efectivo + saldos.banco)
  };
}

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

function crearSpan(clase, texto) {
  const span = document.createElement("span");
  span.className = clase;
  span.textContent = texto;
  return span;
}

// Fila de un movimiento: tipo y dónde, nota, y el monto con su signo.
// Todo como texto, así un "<" en la nota no rompe la pantalla.
export function crearFilaMovimiento(m) {
  const fila = document.createElement("div");
  fila.className = "fila-ledger";
  const cuenta = cuentaMovimiento(m);
  const monto = Number(m.monto) || 0;

  const tipo = crearSpan("fila-tipo", etiquetaTipo(m.tipo));
  tipo.appendChild(crearSpan(`etiqueta-cuenta ${cuenta}`, textoCuenta(m)));

  let clase = "gold", signo = "+";
  if (m.tipo === "traspaso") { clase = ""; signo = "⇄"; }
  else if (esSalida(m) || monto < 0) { clase = "rust"; signo = "−"; }

  fila.append(
    tipo,
    crearSpan("fila-nota", m.nota || ""),
    crearSpan(`fila-monto ${clase}`.trim(), `${signo} ${formatearMoneda(Math.abs(monto))}`)
  );
  return fila;
}
