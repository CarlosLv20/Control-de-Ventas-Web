import {
  listarMovimientos, registrarMovimiento, actualizarMovimiento, eliminarMovimiento
} from "./db.js";
import {
  calcularSaldos, cuentaMovimiento, esSalida, etiquetaTipo, textoCuenta, efectoEnCuenta
} from "./movimientos.js";
import { mostrarAviso, AVISO_CONEXION, crearCelda } from "./comun.js";

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

function formatearFechaCorta(fecha) {
  if (!fecha || !fecha.toDate) return "";
  return fecha.toDate().toLocaleDateString("es-SV", { day: "numeric", month: "short", year: "numeric" });
}

let movimientoEnEdicionId = null;
let movimientosCache = [];

const filtroCuenta = document.getElementById("filtro-cuenta");
const filtroTipo = document.getElementById("filtro-tipo");

async function cargarFondo() {
  movimientosCache = await listarMovimientos();

  const saldos = calcularSaldos(movimientosCache);
  document.getElementById("saldo-fondo").textContent = formatearMoneda(saldos.total);
  document.getElementById("saldo-efectivo").textContent = formatearMoneda(saldos.efectivo);
  document.getElementById("saldo-banco").textContent = formatearMoneda(saldos.banco);

  renderMovimientos();
}

function crearBotonMini(texto, alHacerClic, peligro = false) {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = `boton-mini${peligro ? " peligro" : ""}`;
  boton.textContent = texto;
  boton.addEventListener("click", alHacerClic);
  return boton;
}

// Un traspaso toca las dos cuentas: aparece al filtrar por cualquiera.
function pasaFiltros(m) {
  const cuenta = filtroCuenta.value;
  const tipo = filtroTipo.value;
  if (tipo && m.tipo !== tipo) return false;
  if (cuenta && m.tipo !== "traspaso" && cuentaMovimiento(m) !== cuenta) return false;
  return true;
}

// Monto con signo y color. Con una cuenta elegida, el traspaso muestra si
// entró o salió de esa cuenta.
function crearCeldaMonto(m) {
  const monto = Math.abs(Number(m.monto) || 0);
  const cuenta = filtroCuenta.value;
  let clase = "gold", signo = "+";
  if (m.tipo === "traspaso" && !cuenta) { clase = ""; signo = "⇄"; }
  else if (m.tipo === "traspaso") { if (efectoEnCuenta(m, cuenta) < 0) { clase = "rust"; signo = "−"; } }
  else if (esSalida(m) || Number(m.monto) < 0) { clase = "rust"; signo = "−"; }
  return crearCelda(`num monto ${clase}`.trim(), `${signo} ${formatearMoneda(monto)}`);
}

function crearCeldaNota(m) {
  if (m.tipo === "ganancia" && m.pedidoId) {
    const a = document.createElement("a");
    a.href = `pedidos.html?id=${m.pedidoId}`;
    a.className = "enlace-nombre";
    a.textContent = m.nota || "Ver pedido";
    return crearCelda("nota", a);
  }
  return crearCelda(`nota${m.nota ? "" : " sin-dato"}`, m.nota || "—");
}

function crearCeldaTipo(m) {
  const celda = crearCelda("tipo", etiquetaTipo(m.tipo));
  celda.classList.add(`tipo-${m.tipo}`);
  return celda;
}

function crearFila(m) {
  const fila = document.createElement("tr");
  fila.className = "fila-movimiento";
  const cuenta = cuentaMovimiento(m);
  const fecha = formatearFechaCorta(m.fecha);

  const acciones = crearCelda("acciones");
  // La ganancia la crea el cierre del pedido: no se edita ni se borra suelta,
  // porque descuadraría ese pedido. Para corregirla se reabre el pedido.
  if (m.tipo === "ganancia") {
    acciones.appendChild(Object.assign(document.createElement("span"), {
      className: "automatico", textContent: "Automático"
    }));
  } else {
    const grupo = document.createElement("div");
    grupo.className = "fila-acciones";
    grupo.append(
      crearBotonMini("Editar", () => {
        movimientoEnEdicionId = m.id;
        renderMovimientos();
      }),
      crearBotonMini("Eliminar", () => eliminar(m), true)
    );
    acciones.appendChild(grupo);
  }

  fila.append(
    crearCelda("fecha", fecha),
    crearCeldaTipo(m),
    crearCelda(`cuenta cuenta-${cuenta}`, textoCuenta(m)),
    crearCeldaNota(m),
    crearCeldaMonto(m),
    acciones,
    crearCelda("detalle-movil", [textoCuenta(m), fecha].filter(Boolean).join(" · "))
  );
  return fila;
}

async function eliminar(m) {
  if (!confirm("¿Eliminar este movimiento del Fondo?")) return;
  try {
    await eliminarMovimiento(m.id);
    await cargarFondo();
  } catch (err) {
    console.error("Error eliminando el movimiento:", err);
    mostrarAviso(AVISO_CONEXION);
  }
}

// Opciones de "dónde": en un traspaso dicen hacia dónde va el dinero.
function llenarOpcionesCuenta(select, tipo, valor) {
  const opciones = tipo === "traspaso"
    ? [["banco", "Efectivo → Banco"], ["efectivo", "Banco → Efectivo"]]
    : [["efectivo", "Efectivo"], ["banco", "Banco"]];
  select.innerHTML = "";
  for (const [valorOpcion, texto] of opciones) {
    const opcion = document.createElement("option");
    opcion.value = valorOpcion;
    opcion.textContent = texto;
    select.appendChild(opcion);
  }
  if (valor) select.value = valor;
}

// Edición en la misma fila: cuenta, nota y monto. Fecha y tipo no cambian.
function crearFilaEdicion(m) {
  const fila = document.createElement("tr");
  fila.className = "fila-movimiento editando";

  const selectCuenta = document.createElement("select");
  selectCuenta.className = "celda";
  selectCuenta.setAttribute("aria-label", "Cuenta");
  llenarOpcionesCuenta(selectCuenta, m.tipo, cuentaMovimiento(m));

  const inputNota = document.createElement("input");
  inputNota.className = "celda";
  inputNota.value = m.nota || "";
  inputNota.placeholder = "Nota";
  inputNota.setAttribute("aria-label", "Nota");

  const inputMonto = document.createElement("input");
  inputMonto.className = "celda num";
  inputMonto.type = "number";
  inputMonto.step = "0.01";
  inputMonto.min = "0.01";
  inputMonto.inputMode = "decimal";
  inputMonto.value = m.monto;
  inputMonto.setAttribute("aria-label", "Monto");

  const cancelar = () => {
    movimientoEnEdicionId = null;
    renderMovimientos();
  };

  const guardar = async () => {
    const monto = Number(inputMonto.value);
    if (!Number.isFinite(monto) || monto <= 0) {
      inputMonto.classList.add("invalida");
      mostrarAviso("Escribe un monto mayor que cero.");
      inputMonto.focus();
      return;
    }
    botonGuardar.disabled = true;
    try {
      await actualizarMovimiento(m.id, { monto, cuenta: selectCuenta.value, nota: inputNota.value.trim() });
      movimientoEnEdicionId = null;
      await cargarFondo();
    } catch (err) {
      console.error("Error guardando el movimiento:", err);
      mostrarAviso(AVISO_CONEXION);
      botonGuardar.disabled = false;
    }
  };

  const botonGuardar = crearBotonMini("Guardar", guardar);
  for (const campo of [inputNota, inputMonto]) {
    campo.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); guardar(); }
      if (e.key === "Escape") cancelar();
    });
  }

  const acciones = document.createElement("div");
  acciones.className = "fila-acciones";
  acciones.append(botonGuardar, crearBotonMini("Cancelar", cancelar));

  fila.append(
    crearCelda("fecha", formatearFechaCorta(m.fecha)),
    crearCeldaTipo(m),
    crearCelda("cuenta", selectCuenta),
    crearCelda("nota", inputNota),
    crearCelda("monto", inputMonto),
    crearCelda("acciones", acciones)
  );
  setTimeout(() => inputMonto.focus());
  return fila;
}

// Fecha · Tipo · Cuenta · Nota · Monto · acciones, con entradas, salidas y
// neto de lo filtrado en el pie.
function crearTablaMovimientos(movimientos) {
  const tabla = document.createElement("table");
  tabla.className = "tabla-pedido tabla-movimientos";

  const thead = document.createElement("thead");
  const encabezado = document.createElement("tr");
  for (const [texto, clase] of [["Fecha"], ["Tipo"], ["Cuenta"], ["Nota"], ["Monto", "num"], [""]]) {
    const th = document.createElement("th");
    if (clase) th.className = clase;
    th.textContent = texto;
    encabezado.appendChild(th);
  }
  thead.appendChild(encabezado);
  tabla.appendChild(thead);

  const cuerpo = document.createElement("tbody");
  for (const m of movimientos) {
    cuerpo.appendChild(m.id === movimientoEnEdicionId ? crearFilaEdicion(m) : crearFila(m));
  }
  tabla.appendChild(cuerpo);

  const cuenta = filtroCuenta.value || null;
  let entradas = 0, salidas = 0;
  for (const m of movimientos) {
    const efecto = efectoEnCuenta(m, cuenta);
    if (efecto > 0) entradas += efecto; else salidas -= efecto;
  }
  const neto = entradas - salidas;

  const pie = document.createElement("tfoot");
  const filaPie = document.createElement("tr");
  const etiqueta = crearCelda("", `${movimientos.length} ${movimientos.length === 1 ? "movimiento" : "movimientos"}`);
  etiqueta.colSpan = 3;
  const totales = crearCelda("totales");
  totales.colSpan = 3;
  for (const [nombre, monto, clase] of [
    ["Entró", entradas, "gold"],
    ["Salió", salidas, "rust"],
    ["Neto", neto, neto < 0 ? "rust" : ""]
  ]) {
    const parte = document.createElement("span");
    parte.className = "total-parte";
    const n = document.createElement("span");
    n.className = "total-nombre";
    n.textContent = nombre;
    const v = document.createElement("span");
    v.className = `num ${clase}`.trim();
    v.textContent = nombre === "Neto" && neto < 0 ? `− ${formatearMoneda(-neto)}` : formatearMoneda(monto);
    parte.append(n, v);
    totales.appendChild(parte);
  }
  filaPie.append(etiqueta, totales);
  pie.appendChild(filaPie);
  tabla.appendChild(pie);
  return tabla;
}

function renderMovimientos() {
  const cont = document.getElementById("lista-movimientos");
  cont.innerHTML = "";

  if (movimientosCache.length === 0) {
    cont.innerHTML = '<p class="vacio">Sin movimientos.</p>';
    return;
  }

  const filtrados = movimientosCache.filter(pasaFiltros);
  if (filtrados.length === 0) {
    cont.innerHTML = '<p class="vacio">Sin movimientos con estos filtros.</p>';
    return;
  }
  cont.appendChild(crearTablaMovimientos(filtrados));
}

filtroCuenta.addEventListener("change", renderMovimientos);
filtroTipo.addEventListener("change", renderMovimientos);

const selectTipo = document.getElementById("input-tipo-movimiento");
const selectCuentaNuevo = document.getElementById("input-cuenta-movimiento");

function actualizarCampoCuenta() {
  const esTraspaso = selectTipo.value === "traspaso";
  document.getElementById("etiqueta-cuenta-movimiento").textContent = esTraspaso ? "Dirección" : "Cuenta";
  llenarOpcionesCuenta(selectCuentaNuevo, selectTipo.value);
}

selectTipo.addEventListener("change", actualizarCampoCuenta);

document.getElementById("form-movimiento").addEventListener("submit", async (e) => {
  e.preventDefault();
  const error = document.getElementById("error-movimiento");
  const boton = document.getElementById("boton-registrar-movimiento");
  const tipo = selectTipo.value;
  const cuenta = selectCuentaNuevo.value;
  const monto = Number(document.getElementById("input-monto-movimiento").value);
  const nota = document.getElementById("input-nota-movimiento").value.trim();

  error.textContent = "";
  if (!Number.isFinite(monto) || monto <= 0) {
    error.textContent = "Escribe un monto mayor que cero.";
    return;
  }

  boton.disabled = true;
  try {
    await registrarMovimiento({ tipo, monto, cuenta, nota });
    document.getElementById("form-movimiento").reset();
    actualizarCampoCuenta();
    await cargarFondo();
  } catch (err) {
    console.error("Error registrando el movimiento:", err);
    error.textContent = AVISO_CONEXION;
  } finally {
    boton.disabled = false;
  }
});

actualizarCampoCuenta();
cargarFondo().catch(err => {
  console.error("Error cargando el fondo:", err);
  mostrarAviso("No se pudo cargar el Fondo. Revisa tu conexión.");
});
