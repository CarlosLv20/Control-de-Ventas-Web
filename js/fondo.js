import {
  listarMovimientos, registrarMovimiento, actualizarMovimiento, eliminarMovimiento
} from "./db.js";
import { calcularSaldos, crearFilaMovimiento, cuentaMovimiento } from "./movimientos.js";
import { mostrarAviso, AVISO_CONEXION } from "./comun.js";

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

let movimientoEnEdicionId = null;
let movimientosCache = [];

async function cargarFondo() {
  movimientosCache = await listarMovimientos();

  const saldos = calcularSaldos(movimientosCache);
  document.getElementById("saldo-fondo").textContent = formatearMoneda(saldos.total);
  document.getElementById("saldo-efectivo").textContent = formatearMoneda(saldos.efectivo);
  document.getElementById("saldo-banco").textContent = formatearMoneda(saldos.banco);

  renderMovimientos(movimientosCache);
}

function crearBotonMini(texto, alHacerClic, peligro = false) {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = `boton-mini${peligro ? " peligro" : ""}`;
  boton.textContent = texto;
  boton.addEventListener("click", alHacerClic);
  return boton;
}

function renderMovimientos(movimientos) {
  const cont = document.getElementById("lista-movimientos");
  cont.innerHTML = "";

  if (movimientos.length === 0) {
    cont.innerHTML = '<p class="vacio">Todavía no hay movimientos registrados.</p>';
    return;
  }

  for (const m of movimientos) {
    if (m.id === movimientoEnEdicionId) {
      cont.appendChild(crearFormularioEdicion(m));
      continue;
    }

    const fila = crearFilaMovimiento(m);

    // Los movimientos de tipo "ganancia" los genera el cierre de un pedido
    // automáticamente — no se editan ni se borran sueltos, porque
    // descuadrarían la ganancia ya calculada de ese pedido. Para corregirlos,
    // se reabre el pedido.
    if (m.tipo !== "ganancia") {
      const acciones = document.createElement("div");
      acciones.className = "fila-acciones";
      acciones.append(
        crearBotonMini("Editar", () => {
          movimientoEnEdicionId = m.id;
          renderMovimientos(movimientosCache);
        }),
        crearBotonMini("Eliminar", async () => {
          if (!confirm("¿Eliminar este movimiento del fondo?")) return;
          try {
            await eliminarMovimiento(m.id);
            await cargarFondo();
          } catch (err) {
            console.error("Error eliminando el movimiento:", err);
            mostrarAviso(AVISO_CONEXION);
          }
        }, true)
      );
      fila.appendChild(acciones);
    } else {
      const etiqueta = document.createElement("span");
      etiqueta.className = "fila-nota";
      etiqueta.textContent = "Automático";
      fila.appendChild(etiqueta);
    }

    cont.appendChild(fila);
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

function crearFormularioEdicion(m) {
  const fila = document.createElement("div");
  fila.className = "fila-edicion";

  const inputMonto = document.createElement("input");
  inputMonto.type = "number";
  inputMonto.step = "0.01";
  inputMonto.min = "0.01";
  inputMonto.value = m.monto;
  inputMonto.placeholder = "Monto";
  inputMonto.setAttribute("aria-label", "Monto");

  const selectCuenta = document.createElement("select");
  selectCuenta.setAttribute("aria-label", "Cuenta");
  llenarOpcionesCuenta(selectCuenta, m.tipo, cuentaMovimiento(m));

  const inputNota = document.createElement("input");
  inputNota.value = m.nota || "";
  inputNota.placeholder = "Nota";
  inputNota.setAttribute("aria-label", "Nota");

  const botonGuardar = crearBotonMini("Guardar", async () => {
    const monto = Number(inputMonto.value);
    if (!Number.isFinite(monto) || monto <= 0) {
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
  });

  const botonCancelar = crearBotonMini("Cancelar", () => {
    movimientoEnEdicionId = null;
    renderMovimientos(movimientosCache);
  });

  fila.append(inputMonto, selectCuenta, inputNota, botonGuardar, botonCancelar);
  return fila;
}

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
