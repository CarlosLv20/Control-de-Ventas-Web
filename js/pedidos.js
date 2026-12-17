import {
  listarPedidosConResumen, crearPedido, obtenerPedido,
  calcularResumenPedido, resumenesIguales, guardarResumenPedido,
  listarClientesConResumen, crearCliente,
  listarLineasPedido, agregarLineasPedido, actualizarLinea, eliminarLinea,
  cerrarPedido, reabrirPedido, eliminarPedido, obtenerCliente
} from "./db.js";
import {
  calcularCuadre, etiquetaPago, pendienteLinea, pagosLinea, pagadoLinea, camposDePago, tienePagosDeCobro
} from "./cuadre.js";
import { crearFormularioCobro, textoCobroRegistrado } from "./formulario-cobro.js";
import { crearTablaPedidos } from "./tablas-pedidos.js";
import { crearSelectorCliente } from "./selector-cliente.js";
import { crearBotonIcono } from "./iconos.js";
import { mostrarAviso, AVISO_CONEXION, normalizarNombre, crearCelda } from "./comun.js";

const params = new URLSearchParams(location.search);
const pedidoId = params.get("id");

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

/* ---------- Cantidad y precio unitario de cada línea ---------- */

function calcularTotal(cantidad, unitario) {
  return Math.round(cantidad * unitario * 100) / 100;
}

function esCantidadValida(cantidad) {
  return Number.isInteger(cantidad) && cantidad >= 1;
}

// Las líneas registradas antes de agregar la cantidad no la tienen: valen como 1.
function cantidadLinea(l) {
  return Number(l.cantidad) || 1;
}

// Total de la línea: lo cobrado al cliente, o lo que costó si es compra personal.
function montoLinea(l) {
  return Number(l.esPersonal ? l.costoTemuPersonal : l.precioCobrado) || 0;
}

function unitarioLinea(l) {
  const unitario = l.esPersonal ? l.costoUnitario : l.precioUnitario;
  return unitario != null ? Number(unitario) : montoLinea(l) / cantidadLinea(l);
}

/* ============================================================
   Vista: lista de pedidos
   ============================================================ */
async function iniciarVistaLista() {
  document.getElementById("vista-lista").style.display = "block";
  document.getElementById("vista-detalle").style.display = "none";

  let pedidos = [];
  try {
    pedidos = await listarPedidosConResumen();
    renderListaPedidos(pedidos);
  } catch (err) {
    console.error("Error cargando los pedidos:", err);
    mostrarAviso("No se pudieron cargar los pedidos. Revisa tu conexión.");
  }

  const siguienteNumero = pedidos.length
    ? Math.max(...pedidos.map(p => Number(p.numero) || 0)) + 1
    : 1;
  document.getElementById("input-numero-pedido").value = siguienteNumero;

  document.getElementById("form-nuevo-pedido").addEventListener("submit", async (e) => {
    e.preventDefault();
    const numero = document.getElementById("input-numero-pedido").value;
    const ref = await crearPedido(Number(numero));
    location.href = `pedidos.html?id=${ref.id}`;
  });
}

function renderListaPedidos(pedidos) {
  const cont = document.getElementById("lista-pedidos");
  cont.innerHTML = "";

  if (pedidos.length === 0) {
    cont.innerHTML = '<p class="vacio">Sin pedidos.</p>';
    return;
  }

  cont.appendChild(crearTablaPedidos(pedidos));
}

/* ============================================================
   Vista: detalle de un pedido
   ============================================================ */
let pedidoActual = null;
let clientesCache = [];

async function iniciarVistaDetalle() {
  document.getElementById("vista-lista").style.display = "none";
  document.getElementById("vista-detalle").style.display = "block";

  clientesCache = await listarClientesConResumen();
  crearSelectorCliente({
    input: document.getElementById("input-cliente"),
    obtenerClientes: clientesParaSelector,
    alCambiar: actualizarAyudaCliente
  });
  iniciarCaptura();
  iniciarPegarLista();
  iniciarBarraLineas();
  iniciarDialogoCobro();

  document.querySelectorAll(".selector-modo-opcion").forEach(boton => {
    boton.addEventListener("click", () => cambiarModoCaptura(boton.dataset.modo));
  });
  document.getElementById("form-cierre").addEventListener("submit", manejarCerrarPedido);
  document.getElementById("input-total-temu").addEventListener("input", () => renderResumenCierre(lineasCache));
  document.getElementById("boton-eliminar-pedido").addEventListener("click", async () => {
    if (!confirm("¿Eliminar este pedido completo, con todas sus líneas? Esto no se puede deshacer.")) return;
    await eliminarPedido(pedidoId);
    location.href = "pedidos.html";
  });
  document.getElementById("boton-reabrir-pedido").addEventListener("click", manejarReabrirPedido);

  document.getElementById("boton-toggle-linea").addEventListener("click", () => {
    formLineaAbierto = !formLineaAbierto;
    if (formLineaAbierto) formCierreAbierto = false;
    actualizarVisibilidadFormularios();
    if (formLineaAbierto) enfocarInicioCaptura();
  });
  document.getElementById("boton-toggle-cierre").addEventListener("click", () => {
    formCierreAbierto = !formCierreAbierto;
    if (formCierreAbierto) formLineaAbierto = false;
    actualizarVisibilidadFormularios();
  });

  await cargarDetalle();
}

/* ---------- Clientes: búsqueda por nombre ---------- */

function buscarClientePorNombre(nombre) {
  const clave = normalizarNombre(nombre);
  return clientesCache.find(c => normalizarNombre(c.nombre || "") === clave) || null;
}

// Lo que debe cada cliente: lo pendiente en los demás pedidos (del resumen
// cargado al abrir) más lo pendiente en este pedido según sus líneas actuales,
// así se actualiza al marcar pagos o agregar productos sin recargar.
function clientesParaSelector() {
  const alAbrir = pedidoActual?.resumen?.clientes || {};
  const ahora = {};
  for (const l of lineasCache) {
    if (l.esPersonal || !l.clienteId) continue;
    ahora[l.clienteId] = (ahora[l.clienteId] || 0) + pendienteLinea(l);
  }
  return clientesCache.map(c => {
    const debe = (c.totalPendiente || 0) - (alAbrir[c.id]?.pendiente || 0) + (ahora[c.id] || 0);
    return { id: c.id, nombre: c.nombre, telefono: c.telefono, debe: Math.round(debe * 100) / 100 };
  });
}

// Devuelve el cliente con ese nombre; si no existe, lo crea.
async function obtenerOCrearCliente(nombre) {
  const existente = buscarClientePorNombre(nombre);
  if (existente) return existente;
  const limpio = nombre.trim().replace(/\s+/g, " ");
  const ref = await crearCliente(limpio);
  const nuevo = { id: ref.id, nombre: limpio };
  clientesCache.push(nuevo);
  return nuevo;
}

/* ---------- Modo de captura: por cliente / pegar lista ---------- */

function cambiarModoCaptura(modo) {
  document.querySelectorAll(".selector-modo-opcion").forEach(b => {
    b.classList.toggle("activo", b.dataset.modo === modo);
  });
  document.getElementById("form-linea").style.display = modo === "cliente" ? "block" : "none";
  document.getElementById("form-pegar").style.display = modo === "pegar" ? "block" : "none";
  enfocarInicioCaptura();
}

function enfocarInicioCaptura() {
  if (document.getElementById("form-pegar").style.display === "block") {
    document.getElementById("input-pegar").focus();
  } else if (esCapturaPersonal()) {
    document.querySelector("#filas-captura .captura-producto")?.focus();
  } else {
    document.getElementById("input-cliente").focus();
  }
}

/* ---------- Captura por cliente: varias filas producto + monto ---------- */

function esCapturaPersonal() {
  return document.getElementById("input-tipo-linea").value === "personal";
}

function iniciarCaptura() {
  const form = document.getElementById("form-linea");
  const inputCliente = document.getElementById("input-cliente");

  document.getElementById("input-tipo-linea").addEventListener("change", actualizarCamposSegunTipo);
  inputCliente.addEventListener("input", actualizarAyudaCliente);
  inputCliente.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      document.querySelector("#filas-captura .captura-producto")?.focus();
    }
  });

  document.getElementById("boton-agregar-fila").addEventListener("click", () => {
    agregarFilaCaptura().querySelector(".captura-producto").focus();
  });

  form.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener("submit", manejarGuardarCaptura);

  reiniciarFilasCaptura();
  actualizarCamposSegunTipo();
}

function actualizarCamposSegunTipo() {
  const esPersonal = esCapturaPersonal();
  document.getElementById("campo-cliente").style.display = esPersonal ? "none" : "flex";
  document.getElementById("campo-pagado").style.display = esPersonal ? "none" : "flex";
  document.getElementById("etiqueta-monto").textContent = esPersonal ? "Costo unit." : "Precio unit.";
  actualizarTotalCaptura();
}

function actualizarAyudaCliente() {
  const nombre = document.getElementById("input-cliente").value.trim();
  const ayuda = document.getElementById("ayuda-cliente");
  if (!nombre) {
    ayuda.textContent = "";
  } else if (buscarClientePorNombre(nombre)) {
    ayuda.textContent = "✓ Cliente existente";
  } else {
    ayuda.textContent = "Cliente nuevo";
  }
}

function agregarFilaCaptura() {
  const cont = document.getElementById("filas-captura");
  const fila = document.createElement("div");
  fila.className = "fila-captura";

  const inputProducto = document.createElement("input");
  inputProducto.type = "text";
  inputProducto.className = "captura-producto";
  inputProducto.placeholder = "Producto";
  inputProducto.setAttribute("aria-label", "Producto");

  const inputCantidad = document.createElement("input");
  inputCantidad.type = "number";
  inputCantidad.step = "1";
  inputCantidad.min = "1";
  inputCantidad.value = "1";
  inputCantidad.inputMode = "numeric";
  inputCantidad.className = "captura-cantidad";
  inputCantidad.setAttribute("aria-label", "Cantidad");

  const inputMonto = document.createElement("input");
  inputMonto.type = "number";
  inputMonto.step = "0.01";
  inputMonto.min = "0";
  inputMonto.inputMode = "decimal";
  inputMonto.className = "captura-monto";
  inputMonto.placeholder = "0.00";
  inputMonto.setAttribute("aria-label", "Precio unitario");

  const totalFila = document.createElement("span");
  totalFila.className = "captura-total-fila";
  totalFila.textContent = formatearMoneda(0);

  const botonQuitar = document.createElement("button");
  botonQuitar.type = "button";
  botonQuitar.className = "boton-mini";
  botonQuitar.textContent = "✕";
  botonQuitar.title = "Quitar fila";
  botonQuitar.addEventListener("click", () => {
    fila.remove();
    if (!cont.children.length) agregarFilaCaptura();
    actualizarTotalCaptura();
  });

  // Enter: producto → cantidad → precio → fila siguiente (o una nueva al final)
  const alPresionarEnter = (destino) => (e) => {
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      destino();
    }
  };
  inputProducto.addEventListener("keydown", alPresionarEnter(() => inputCantidad.select()));
  inputCantidad.addEventListener("keydown", alPresionarEnter(() => inputMonto.focus()));
  inputMonto.addEventListener("keydown", alPresionarEnter(() => {
    const siguiente = fila.nextElementSibling || agregarFilaCaptura();
    siguiente.querySelector(".captura-producto").focus();
  }));

  for (const input of [inputProducto, inputCantidad, inputMonto]) {
    input.addEventListener("input", () => {
      fila.classList.remove("invalida");
      totalFila.textContent = formatearMoneda(
        calcularTotal(Number(inputCantidad.value) || 0, Number(inputMonto.value) || 0));
      actualizarTotalCaptura();
    });
  }

  fila.append(inputProducto, inputCantidad, inputMonto, totalFila, botonQuitar);
  cont.appendChild(fila);
  return fila;
}

function reiniciarFilasCaptura() {
  document.getElementById("filas-captura").innerHTML = "";
  agregarFilaCaptura();
  actualizarTotalCaptura();
}

function actualizarTotalCaptura() {
  const filas = leerFilasCaptura().filas;
  const unidades = filas.reduce((s, f) => s + f.cantidad, 0);
  const total = filas.reduce((s, f) => s + calcularTotal(f.cantidad, f.unitario), 0);
  document.getElementById("total-captura").textContent = filas.length
    ? `${unidades} unidad${unidades === 1 ? "" : "es"} · ${formatearMoneda(total)}`
    : "";
}

// Lee las filas con producto escrito. Una fila con producto pero sin precio
// o con cantidad menor a 1 se marca como inválida; las filas vacías se ignoran.
function leerFilasCaptura() {
  const filas = [];
  const invalidas = [];
  for (const fila of document.querySelectorAll("#filas-captura .fila-captura")) {
    const producto = fila.querySelector(".captura-producto").value.trim();
    const textoMonto = fila.querySelector(".captura-monto").value.trim();
    if (!producto && !textoMonto) continue;
    const cantidad = Number(fila.querySelector(".captura-cantidad").value);
    const unitario = Number(textoMonto);
    if (!producto || !esCantidadValida(cantidad) || textoMonto === "" ||
        !Number.isFinite(unitario) || unitario < 0) {
      invalidas.push(fila);
      continue;
    }
    filas.push({ producto, cantidad, unitario });
  }
  return { filas, invalidas };
}

// Guarda cantidad y precio unitario, y también el total de la línea
// (precioCobrado / costoTemuPersonal), que es lo que suman los totales,
// la ganancia del pedido y el recibo.
function construirLinea({ producto, cantidad, unitario }, cliente, pagado) {
  const total = calcularTotal(cantidad, unitario);
  if (!cliente) {
    return {
      producto, cantidad, esPersonal: true, pagado: false,
      costoUnitario: unitario, costoTemuPersonal: total,
      precioUnitario: null, precioCobrado: null,
      clienteId: null, clienteNombre: null
    };
  }
  return {
    producto, cantidad, esPersonal: false, pagado,
    metodoPago: pagado ? "efectivo" : null,
    precioUnitario: unitario, precioCobrado: total,
    costoUnitario: null, costoTemuPersonal: null,
    clienteId: cliente.id, clienteNombre: cliente.nombre
  };
}

async function manejarGuardarCaptura(e) {
  e.preventDefault();
  const error = document.getElementById("error-captura");
  const ok = document.getElementById("ok-captura");
  const boton = document.getElementById("boton-guardar-captura");
  error.textContent = "";
  ok.textContent = "";

  const esPersonal = esCapturaPersonal();
  const nombreCliente = document.getElementById("input-cliente").value.trim();
  const { filas, invalidas } = leerFilasCaptura();

  if (!esPersonal && !nombreCliente) {
    error.textContent = "Escribe el nombre del cliente.";
    document.getElementById("input-cliente").focus();
    return;
  }
  if (invalidas.length) {
    invalidas.forEach(f => f.classList.add("invalida"));
    error.textContent = "Revisa las filas marcadas: cada producto necesita cantidad (mínimo 1) y precio.";
    invalidas[0].querySelector(".captura-producto").focus();
    return;
  }
  if (!filas.length) {
    error.textContent = "Agrega al menos un producto.";
    return;
  }

  boton.disabled = true;
  boton.textContent = "Guardando…";
  try {
    const cliente = esPersonal ? null : await obtenerOCrearCliente(nombreCliente);
    const pagado = document.getElementById("input-pagado-ya").checked;
    const nuevas = filas.map(f => construirLinea(f, cliente, pagado));
    const guardadas = await agregarLineasPedido(pedidoId, nuevas, calcularResumenPedido([...lineasCache, ...nuevas]));
    lineasCache.push(...guardadas);

    ok.textContent = `✓ ${filas.length} producto${filas.length === 1 ? "" : "s"} guardado${filas.length === 1 ? "" : "s"}` +
      (cliente ? ` para ${cliente.nombre}` : "");

    // Listo para el siguiente cliente: se conserva el tipo, se limpia lo demás.
    document.getElementById("input-cliente").value = "";
    document.getElementById("input-pagado-ya").checked = false;
    actualizarAyudaCliente();
    reiniciarFilasCaptura();
    enfocarInicioCaptura();
    refrescarLineas();
  } catch (err) {
    console.error("Error guardando productos:", err);
    error.textContent = "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo; no se perdió lo que escribiste.";
  } finally {
    boton.disabled = false;
    boton.textContent = "Guardar productos";
  }
}

/* ---------- Pegar lista: "cliente, producto, precio" por línea ---------- */

function iniciarPegarLista() {
  const input = document.getElementById("input-pegar");
  input.addEventListener("input", actualizarResumenPegar);
  document.getElementById("form-pegar").addEventListener("submit", manejarGuardarPegar);
}

function convertirPrecio(texto) {
  const limpio = texto.replace(/[$\s]/g, "");
  if (limpio === "") return NaN;
  return Number(limpio);
}

// Cada línea: cliente, producto, [cantidad,] precio unitario. Acepta tabuladores
// (Excel), punto y coma o comas. El producto puede llevar comas: se toma todo lo
// que hay en medio. La cantidad solo se reconoce si es un número entero suelto
// justo antes del precio; si no está, vale 1.
function parsearLista(texto) {
  const items = [];
  const errores = [];

  texto.split(/\r?\n/).forEach((renglon, i) => {
    if (!renglon.trim()) return;
    const separador = renglon.includes("\t") ? "\t" : renglon.includes(";") ? ";" : ",";
    const partes = renglon.split(separador).map(p => p.trim());
    if (partes.length < 3) {
      errores.push(`Línea ${i + 1}: faltan datos (cliente, producto, precio)`);
      return;
    }
    const cliente = partes[0];
    const precio = convertirPrecio(partes[partes.length - 1]);
    let cantidad = 1;
    let finProducto = -1;
    if (partes.length >= 4 && /^\d+$/.test(partes[partes.length - 2])) {
      cantidad = Number(partes[partes.length - 2]);
      finProducto = -2;
    }
    const producto = partes.slice(1, finProducto).join(separador === "\t" ? " " : `${separador} `).trim();
    if (!cliente || !producto) {
      errores.push(`Línea ${i + 1}: falta el cliente o el producto`);
    } else if (!Number.isFinite(precio) || precio < 0) {
      errores.push(`Línea ${i + 1}: el precio "${partes[partes.length - 1]}" no es un número`);
    } else if (!esCantidadValida(cantidad)) {
      errores.push(`Línea ${i + 1}: la cantidad debe ser 1 o más`);
    } else {
      items.push({ cliente, producto, cantidad, unitario: precio });
    }
  });

  return { items, errores };
}

function actualizarResumenPegar() {
  const { items, errores } = parsearLista(document.getElementById("input-pegar").value);
  const nombres = new Map();
  for (const it of items) nombres.set(normalizarNombre(it.cliente), it.cliente);
  const nuevos = [...nombres.values()].filter(n => !buscarClientePorNombre(n)).length;
  const total = items.reduce((s, it) => s + calcularTotal(it.cantidad, it.unitario), 0);
  const unidades = items.reduce((s, it) => s + it.cantidad, 0);

  document.getElementById("resumen-pegar").textContent = items.length
    ? `${unidades} unidad${unidades === 1 ? "" : "es"} para ${nombres.size} cliente${nombres.size === 1 ? "" : "s"}` +
      (nuevos ? ` (${nuevos} nuevo${nuevos === 1 ? "" : "s"})` : "") + ` · ${formatearMoneda(total)}`
    : "";
  document.getElementById("error-pegar").textContent = errores.join(" · ");
  document.getElementById("ok-pegar").textContent = "";
}

async function manejarGuardarPegar(e) {
  e.preventDefault();
  const error = document.getElementById("error-pegar");
  const ok = document.getElementById("ok-pegar");
  const boton = document.getElementById("boton-guardar-pegar");
  const { items, errores } = parsearLista(document.getElementById("input-pegar").value);

  if (errores.length) {
    error.textContent = "Corrige estas líneas antes de guardar: " + errores.join(" · ");
    return;
  }
  if (!items.length) {
    error.textContent = "Pega al menos una línea.";
    return;
  }

  boton.disabled = true;
  boton.textContent = "Guardando…";
  try {
    // Los clientes se resuelven uno a uno para no crear el mismo dos veces.
    const clientesPorNombre = new Map();
    for (const it of items) {
      const clave = normalizarNombre(it.cliente);
      if (!clientesPorNombre.has(clave)) {
        clientesPorNombre.set(clave, await obtenerOCrearCliente(it.cliente));
      }
    }
    const pagado = document.getElementById("input-pagado-pegar").checked;
    const lineas = items.map(it =>
      construirLinea(it, clientesPorNombre.get(normalizarNombre(it.cliente)), pagado));
    const guardadas = await agregarLineasPedido(pedidoId, lineas, calcularResumenPedido([...lineasCache, ...lineas]));
    lineasCache.push(...guardadas);

    document.getElementById("input-pegar").value = "";
    document.getElementById("input-pagado-pegar").checked = false;
    actualizarResumenPegar();
    ok.textContent = `✓ ${lineas.length} productos guardados para ${clientesPorNombre.size} clientes`;
    refrescarLineas();
  } catch (err) {
    console.error("Error guardando la lista:", err);
    error.textContent = "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo; la lista sigue aquí.";
  } finally {
    boton.disabled = false;
    boton.textContent = "Guardar lista";
  }
}

let lineaEnEdicionId = null;
let lineasCache = [];
let formLineaAbierto = false;
let formCierreAbierto = false;

function actualizarVisibilidadFormularios() {
  const cerrado = pedidoActual && pedidoActual.estado === "cerrado";
  document.getElementById("acciones-pedido").style.display = cerrado ? "none" : "flex";
  document.getElementById("bloque-form-linea").style.display = (!cerrado && formLineaAbierto) ? "block" : "none";
  document.getElementById("bloque-cierre").style.display = (!cerrado && formCierreAbierto) ? "block" : "none";

  document.getElementById("boton-toggle-linea").classList.toggle("activo-toggle", formLineaAbierto);
  document.getElementById("boton-toggle-cierre").classList.toggle("activo-toggle", formCierreAbierto);
}

async function cargarDetalle() {
  pedidoActual = await obtenerPedido(pedidoId);

  if (!pedidoActual) {
    document.getElementById("titulo-pedido").textContent = "Pedido no encontrado";
    return;
  }

  document.getElementById("titulo-pedido").textContent = `Pedido ${pedidoActual.numero}`;
  document.getElementById("estado-pedido").textContent =
    pedidoActual.estado === "cerrado" ? "Cerrado" : "Abierto";

  lineasCache = await listarLineasPedido(pedidoId);
  corregirResumenSiHaceFalta();
  refrescarLineas();

  const cerrado = pedidoActual.estado === "cerrado";
  actualizarVisibilidadFormularios();
  document.getElementById("bloque-resultado").style.display = cerrado ? "block" : "none";

  const botonEliminarPedido = document.getElementById("boton-eliminar-pedido");
  botonEliminarPedido.style.display = cerrado ? "none" : "inline-block";
  document.getElementById("boton-reabrir-pedido").style.display = cerrado ? "inline-flex" : "none";

  if (cerrado) renderResultadoCierre(pedidoActual);
}

// Si el resumen guardado no coincide con las líneas (pedidos de antes de
// guardar resúmenes, o datos cambiados a mano en Firebase), se corrige aquí.
// Es una mejora por detrás: si falla, el pedido se sigue viendo bien.
function corregirResumenSiHaceFalta() {
  const resumen = calcularResumenPedido(lineasCache);
  if (resumenesIguales(pedidoActual.resumen, resumen)) return;
  pedidoActual.resumen = resumen;
  guardarResumenPedido(pedidoId, resumen).catch(err => {
    console.error("No se pudo actualizar el resumen del pedido:", err);
  });
}

// Redibuja la lista desde lo que ya tenemos en memoria, sin volver a Firebase.
function refrescarLineas() {
  renderLineas(lineasCache);
  renderResumenCierre(lineasCache);
}

function agruparLineasPorCliente(lineas) {
  const grupos = new Map();

  for (const l of lineas) {
    const clave = l.esPersonal ? "__personal__" : (l.clienteId || "__sin_cliente__");
    if (!grupos.has(clave)) {
      grupos.set(clave, {
        clave,
        nombre: l.esPersonal ? "Compra personal" : (l.clienteNombre || "Sin cliente"),
        esPersonal: !!l.esPersonal,
        lineas: []
      });
    }
    grupos.get(clave).lineas.push(l);
  }

  // Compras personales siempre al final; el resto, alfabético por nombre.
  return Array.from(grupos.values()).sort((a, b) => {
    if (a.esPersonal !== b.esPersonal) return a.esPersonal ? 1 : -1;
    return a.nombre.localeCompare(b.nombre);
  });
}

/* ---------- Pedidos largos: buscador, solo pendientes y grupos plegables ---------- */

// La barra aparece desde este número de clientes; en un pedido corto sobra.
const CLIENTES_PARA_BARRA = 4;
let busquedaLineas = "";
let soloPendientes = false;
const gruposPlegados = new Set();

function hayFiltros() {
  return !!busquedaLineas || soloPendientes;
}

// Lo que se ve de cada grupo: buscar el nombre del cliente muestra todo lo
// suyo; si no, solo los productos que coinciden. "Solo pendientes" deja lo
// que falta cobrar (las compras personales no se cobran: se ocultan).
function filtrarGrupos(grupos) {
  const clave = normalizarNombre(busquedaLineas);
  return grupos.map(g => {
    if (soloPendientes && g.esPersonal) return null;
    const nombreCoincide = clave && normalizarNombre(g.nombre).includes(clave);
    const visibles = g.lineas.filter(l =>
      (!soloPendientes || pendienteLinea(l) > 0 || l.id === lineaEnEdicionId) &&
      (!clave || nombreCoincide || normalizarNombre(l.producto || "").includes(clave)));
    return visibles.length ? { ...g, visibles } : null;
  }).filter(Boolean);
}

function estaPlegado(grupo) {
  // Al buscar o filtrar se abren los grupos, para ver qué coincide.
  return gruposPlegados.has(grupo.clave) && !hayFiltros();
}

function alternarGrupo(grupo) {
  gruposPlegados.has(grupo.clave) ? gruposPlegados.delete(grupo.clave) : gruposPlegados.add(grupo.clave);
  renderLineas(lineasCache);
}

function crearBotonPlegar(grupo) {
  const boton = document.createElement("button");
  boton.type = "button";
  const plegado = estaPlegado(grupo);
  boton.className = `plegar-grupo${plegado ? " plegado" : ""}`;
  boton.setAttribute("aria-expanded", String(!plegado));
  boton.title = plegado ? "Mostrar productos" : "Ocultar productos";
  boton.innerHTML = '<svg class="icono" aria-hidden="true"><use href="img/iconos.svg#flecha-abajo"/></svg>';
  boton.addEventListener("click", (e) => {
    e.stopPropagation();
    alternarGrupo(grupo);
  });
  return boton;
}

function actualizarBarraLineas(grupos) {
  const barra = document.getElementById("barra-lineas");
  const clientes = grupos.filter(g => !g.esPersonal).length;
  barra.hidden = clientes < CLIENTES_PARA_BARRA && !hayFiltros() && gruposPlegados.size === 0;
  const todosPlegados = grupos.length > 0 && grupos.every(g => gruposPlegados.has(g.clave));
  document.getElementById("boton-plegar").textContent = todosPlegados ? "Desplegar todo" : "Plegar todo";
  const filtro = document.getElementById("filtro-pendientes");
  filtro.classList.toggle("activo", soloPendientes);
  filtro.setAttribute("aria-pressed", String(soloPendientes));
}

function iniciarBarraLineas() {
  document.getElementById("buscar-lineas").addEventListener("input", (e) => {
    busquedaLineas = e.target.value.trim();
    renderLineas(lineasCache);
  });
  document.getElementById("filtro-pendientes").addEventListener("click", () => {
    soloPendientes = !soloPendientes;
    renderLineas(lineasCache);
  });
  document.getElementById("boton-plegar").addEventListener("click", () => {
    const grupos = agruparLineasPorCliente(lineasCache);
    if (grupos.every(g => gruposPlegados.has(g.clave))) gruposPlegados.clear();
    else grupos.forEach(g => gruposPlegados.add(g.clave));
    renderLineas(lineasCache);
  });
}

function renderLineas(lineas) {
  const cont = document.getElementById("lista-lineas");
  cont.innerHTML = "";

  const todosLosGrupos = agruparLineasPorCliente(lineas);
  actualizarBarraLineas(todosLosGrupos);

  if (lineas.length === 0) {
    cont.innerHTML = '<p class="vacio">Todavía no hay líneas en este pedido.</p>';
    return;
  }

  const grupos = filtrarGrupos(todosLosGrupos);
  if (grupos.length === 0) {
    cont.innerHTML = soloPendientes && !busquedaLineas
      ? '<p class="vacio">Todo está cobrado.</p>'
      : '<p class="vacio">Sin resultados.</p>';
    return;
  }

  const cerrado = pedidoActual.estado === "cerrado";
  const tabla = document.createElement("table");
  tabla.className = `tabla-pedido${cerrado ? " cerrado" : ""}`;
  tabla.innerHTML = `
    <thead>
      <tr>
        <th>Cliente</th>
        <th>Producto</th>
        <th class="centro">Cant.</th>
        <th class="num">P. unitario</th>
        <th class="num">Total</th>
        <th>Estado</th>
        ${cerrado ? "" : '<th class="col-boton">Editar</th><th class="col-boton">Eliminar</th>'}
      </tr>
    </thead>
  `;
  const cuerpo = document.createElement("tbody");

  for (const grupo of grupos) {
    const plegado = estaPlegado(grupo);
    cuerpo.appendChild(crearEncabezadoMovil(grupo));
    if (!plegado) {
      grupo.visibles.forEach((l, i) => {
        const primera = i === 0;
        cuerpo.appendChild(l.id === lineaEnEdicionId
          ? crearFormularioEdicion(l, grupo, primera)
          : crearFilaLinea(l, grupo, primera, cerrado));
      });
    }
    cuerpo.appendChild(crearFilaSubtotal(grupo, cerrado, plegado));
  }
  tabla.appendChild(cuerpo);
  const visibles = grupos.flatMap(g => g.visibles);
  tabla.appendChild(crearPieTabla(visibles, cerrado, hayFiltros() ? lineas.length : 0));
  cont.appendChild(tabla);
}

function textoUnidades(n) {
  return `${n} unidad${n === 1 ? "" : "es"}`;
}

function crearSaldo(debe, textoDebe, textoAlDia) {
  const saldo = document.createElement("span");
  saldo.className = `grupo-debe ${debe ? "debe" : "al-dia"}`;
  saldo.textContent = debe ? `${textoDebe} ${formatearMoneda(debe)}` : textoAlDia;
  return saldo;
}

// En celular la tabla se ve como tarjetas: cada cliente abre con su nombre
// y cierra con su subtotal. En computadora el nombre va en la columna Cliente.
function crearEncabezadoMovil(grupo) {
  const fila = document.createElement("tr");
  fila.className = "solo-movil";
  const nombre = crearCelda();
  const etiqueta = document.createElement("span");
  etiqueta.className = "grupo-nombre";
  etiqueta.textContent = grupo.nombre;
  nombre.append(crearBotonPlegar(grupo), etiqueta);
  fila.appendChild(nombre);
  return fila;
}

function crearCeldaCliente(grupo, primera) {
  const celda = crearCelda(`cliente${primera ? "" : " cliente-repetido"}`);
  if (primera) {
    const nombre = document.createElement("span");
    nombre.textContent = grupo.nombre;
    celda.append(crearBotonPlegar(grupo), nombre);
  }
  if (grupo.esPersonal) celda.classList.add("personal");
  return celda;
}

function crearFilaLinea(l, grupo, primera, cerrado) {
  const fila = document.createElement("tr");
  fila.className = "fila-linea";

  const total = crearCelda("num total-linea", formatearMoneda(montoLinea(l)));
  if (l.esPersonal) total.classList.add("rust");

  // El estado sale de los cobros: se cambia con "Cobrar" o anulando un cobro.
  const estado = crearCelda("estado");
  if (!l.esPersonal) {
    const info = etiquetaPago(l);
    const indicador = document.createElement("span");
    indicador.className = `estado-pago ${info.clase}`;
    indicador.textContent = info.texto;
    if (info.detalle) indicador.title = info.detalle;
    estado.appendChild(indicador);
  }

  fila.append(
    crearCeldaCliente(grupo, primera),
    crearCelda("producto", l.producto),
    crearCelda("centro cant", String(cantidadLinea(l))),
    crearCelda("num unit", formatearMoneda(unitarioLinea(l))),
    total,
    crearCelda("detalle-movil", `${cantidadLinea(l)} × ${formatearMoneda(unitarioLinea(l))}`),
    estado
  );

  if (!cerrado) {
    fila.append(
      crearCelda("col-boton", crearBotonIcono("editar", "Editar", () => {
        lineaEnEdicionId = l.id;
        refrescarLineas();
        document.querySelector(".fila-linea.editando input")?.focus();
      })),
      crearCelda("col-boton", crearBotonIcono("eliminar", "Eliminar", () => eliminarLineaAlInstante(l)))
    );
  }
  return fila;
}

// Plegado, el subtotal es la única fila del cliente: lleva su nombre y
// cuántos productos tiene, y al tocarla se despliega.
function crearFilaSubtotal(grupo, cerrado, plegado = false) {
  const unidades = grupo.lineas.reduce((s, l) => s + cantidadLinea(l), 0);
  const total = grupo.lineas.reduce((s, l) => s + montoLinea(l), 0);
  const productos = `${grupo.lineas.length} ${grupo.lineas.length === 1 ? "producto" : "productos"}`;

  const fila = document.createElement("tr");
  fila.className = `subtotal${plegado ? " plegado" : ""}`;
  let etiqueta;
  if (plegado) {
    const celdaCliente = crearCeldaCliente(grupo, true);
    etiqueta = crearCelda("", `${productos} · ${textoUnidades(unidades)}`);
    etiqueta.colSpan = 3;
    fila.appendChild(celdaCliente);
    fila.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      alternarGrupo(grupo);
    });
  } else {
    etiqueta = crearCelda("", grupo.esPersonal
      ? `Subtotal de compras personales · ${textoUnidades(unidades)}`
      : `Subtotal de ${grupo.nombre} · ${textoUnidades(unidades)}`);
    etiqueta.colSpan = 4;
  }

  const monto = crearCelda("num", formatearMoneda(total));
  if (grupo.esPersonal) monto.classList.add("rust");

  const saldo = crearCelda("estado");
  if (!grupo.esPersonal) {
    const debe = Math.round(grupo.lineas.reduce((s, l) => s + pendienteLinea(l), 0) * 100) / 100;
    saldo.appendChild(crearSaldo(debe, "debe", "al día"));
    if (debe && !cerrado && grupo.clave !== "__sin_cliente__") {
      const boton = document.createElement("button");
      boton.type = "button";
      boton.className = "cobrar-todo";
      boton.textContent = "Cobrar";
      boton.title = `Registrar un cobro de ${grupo.nombre}`;
      boton.addEventListener("click", () => abrirCobro(grupo));
      saldo.appendChild(boton);
    }
  }

  fila.append(etiqueta, monto, saldo);
  if (!cerrado) fila.append(crearCelda("col-boton"), crearCelda("col-boton"));
  return fila;
}

// totalLineas > 0 cuando hay filtros: el pie dice cuántos productos se ven.
function crearPieTabla(lineas, cerrado, totalLineas = 0) {
  const ventas = lineas.filter(l => !l.esPersonal);
  const unidades = ventas.reduce((s, l) => s + cantidadLinea(l), 0);
  const total = ventas.reduce((s, l) => s + montoLinea(l), 0);
  const porCobrar = Math.round(ventas.reduce((s, l) => s + pendienteLinea(l), 0) * 100) / 100;

  const pie = document.createElement("tfoot");
  const fila = document.createElement("tr");
  const etiqueta = crearCelda("", totalLineas
    ? `Mostrando ${lineas.length} de ${totalLineas} productos · ${textoUnidades(unidades)}`
    : `Total cobrado a clientes · ${textoUnidades(unidades)}`);
  etiqueta.colSpan = 4;
  const saldo = crearCelda("estado");
  saldo.appendChild(crearSaldo(porCobrar, "por cobrar", "todo cobrado"));

  // Cuánto entró en efectivo y cuánto por transferencia.
  const { efectivo, transferencia } = calcularCuadre(lineas, 0);
  if (efectivo || transferencia) {
    for (const texto of [`${formatearMoneda(efectivo)} efectivo`, `${formatearMoneda(transferencia)} transferencia`]) {
      const forma = document.createElement("span");
      forma.className = "formas-pago";
      forma.textContent = texto;
      saldo.appendChild(forma);
    }
  }

  fila.append(etiqueta, crearCelda("num", formatearMoneda(total)), saldo);
  if (!cerrado) fila.append(crearCelda("col-boton"), crearCelda("col-boton"));
  pie.appendChild(fila);
  return pie;
}

/* ---------- Cambios al instante: se ven de inmediato y se guardan por detrás ---------- */

// Cobrar desde el pedido: el mismo formulario de la ficha del cliente,
// solo con lo que ese cliente debe en este pedido.
async function abrirCobro(grupo) {
  const dialogo = document.getElementById("dialogo-cobro");
  const cont = document.getElementById("contenedor-cobro-pedido");
  let cliente;
  try {
    cliente = await obtenerCliente(grupo.clave);
  } catch (err) {
    console.error("Error leyendo el cliente:", err);
    mostrarAviso("No se pudo abrir el cobro. Revisa tu conexión.");
    return;
  }
  const formulario = crearFormularioCobro({
    cliente: cliente || { id: grupo.clave, nombre: grupo.nombre },
    compras: [{ pedido: pedidoActual, lineas: grupo.lineas }],
    alGuardar: async (cobro) => {
      dialogo.close();
      mostrarAviso(textoCobroRegistrado(cobro), "ok");
      try {
        lineasCache = await listarLineasPedido(pedidoId);
      } catch (err) {
        console.error("Error recargando el pedido:", err);
      }
      refrescarLineas();
    }
  });
  document.getElementById("titulo-cobro").textContent = `Cobrar a ${grupo.nombre}`;
  cont.innerHTML = "";
  cont.appendChild(formulario.elemento);
  dialogo.showModal();
  formulario.enfocar();
}

function iniciarDialogoCobro() {
  const dialogo = document.getElementById("dialogo-cobro");
  document.getElementById("cerrar-cobro").addEventListener("click", () => dialogo.close());
  // Tocar fuera del cuadro también lo cierra.
  dialogo.addEventListener("click", (e) => {
    if (e.target === dialogo) dialogo.close();
  });
}

async function eliminarLineaAlInstante(l) {
  if (tienePagosDeCobro(l)) {
    mostrarAviso(`"${l.producto}" tiene pagos de un cobro. Anula el cobro en la ficha del cliente para eliminarlo.`);
    return;
  }
  if (!confirm(`¿Eliminar la línea "${l.producto}"?`)) return;
  const posicion = lineasCache.indexOf(l);
  lineasCache.splice(posicion, 1);
  refrescarLineas();
  try {
    await eliminarLinea(pedidoId, l.id, calcularResumenPedido(lineasCache));
  } catch (err) {
    console.error("Error eliminando la línea:", err);
    lineasCache.splice(posicion, 0, l);
    refrescarLineas();
    mostrarAviso(`No se pudo eliminar "${l.producto}". Revisa tu conexión.`);
  }
}

// Edición dentro de la misma fila: producto, cantidad y precio unitario se
// vuelven campos y el total se recalcula al escribir. Enter guarda y Esc cancela.
function crearFormularioEdicion(l, grupo, primera) {
  const fila = document.createElement("tr");
  fila.className = "fila-linea editando";

  const inputProducto = document.createElement("input");
  inputProducto.className = "celda";
  inputProducto.value = l.producto;
  inputProducto.placeholder = "Producto";
  inputProducto.setAttribute("aria-label", "Producto");

  const inputCantidad = document.createElement("input");
  inputCantidad.className = "celda num cant";
  inputCantidad.type = "number";
  inputCantidad.step = "1";
  inputCantidad.min = "1";
  inputCantidad.inputMode = "numeric";
  inputCantidad.value = cantidadLinea(l);
  inputCantidad.setAttribute("aria-label", "Cantidad");

  const inputUnitario = document.createElement("input");
  inputUnitario.className = "celda num unit";
  inputUnitario.type = "number";
  inputUnitario.step = "0.01";
  inputUnitario.min = "0";
  inputUnitario.inputMode = "decimal";
  inputUnitario.value = Math.round(unitarioLinea(l) * 100) / 100;
  inputUnitario.setAttribute("aria-label", l.esPersonal ? "Costo unitario" : "Precio unitario");

  const total = crearCelda("num total-linea", formatearMoneda(montoLinea(l)));
  const recalcular = () => {
    total.textContent = formatearMoneda(
      calcularTotal(Number(inputCantidad.value) || 0, Number(inputUnitario.value) || 0));
  };
  inputCantidad.addEventListener("input", recalcular);
  inputUnitario.addEventListener("input", recalcular);

  const cancelar = () => {
    lineaEnEdicionId = null;
    refrescarLineas();
  };

  const botonGuardar = crearBotonIcono("guardar", "Guardar", guardar);
  const botonCancelar = crearBotonIcono("cancelar", "Cancelar", cancelar);

  async function guardar() {
    const producto = inputProducto.value.trim();
    const cantidad = Number(inputCantidad.value);
    const unitario = Number(inputUnitario.value);
    if (!producto) {
      mostrarAviso("Escribe el nombre del producto.");
      inputProducto.focus();
      return;
    }
    if (!esCantidadValida(cantidad)) {
      mostrarAviso("La cantidad debe ser un número entero de 1 o más.");
      inputCantidad.focus();
      return;
    }
    if (inputUnitario.value === "" || !Number.isFinite(unitario) || unitario < 0) {
      mostrarAviso("Escribe un precio válido.");
      inputUnitario.focus();
      return;
    }

    const cambios = { producto, cantidad };
    if (l.esPersonal) {
      cambios.costoUnitario = unitario;
      cambios.costoTemuPersonal = calcularTotal(cantidad, unitario);
    } else {
      cambios.precioUnitario = unitario;
      cambios.precioCobrado = calcularTotal(cantidad, unitario);
      // Con pagos de un cobro: el precio no puede quedar por debajo de lo pagado.
      if (tienePagosDeCobro(l)) {
        const pagado = pagadoLinea(l);
        if (cambios.precioCobrado < pagado - 0.004) {
          mostrarAviso(`Ya tiene ${formatearMoneda(pagado)} pagado. Anula el cobro para bajar el precio.`);
          inputUnitario.focus();
          return;
        }
        const pagos = pagosLinea(l);
        Object.assign(cambios, camposDePago({ ...l, ...cambios }, pagos.transferencia, pagos.efectivo));
      }
    }

    botonGuardar.disabled = true;
    try {
      const resumen = calcularResumenPedido(lineasCache.map(x => (x === l ? { ...l, ...cambios } : x)));
      await actualizarLinea(pedidoId, l.id, cambios, resumen);
      Object.assign(l, cambios);
      lineaEnEdicionId = null;
      refrescarLineas();
    } catch (err) {
      // La fila sigue abierta con lo que escribiste, para reintentar.
      console.error("Error guardando la línea:", err);
      mostrarAviso(AVISO_CONEXION);
      botonGuardar.disabled = false;
    }
  }

  fila.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); guardar(); }
    if (e.key === "Escape") cancelar();
  });

  fila.append(
    crearCeldaCliente(grupo, primera),
    crearCelda("producto", inputProducto),
    crearCelda("centro cant", inputCantidad),
    crearCelda("num unit", inputUnitario),
    total,
    crearCelda("detalle-movil"),
    crearCelda("estado"),
    crearCelda("col-boton", botonGuardar),
    crearCelda("col-boton", botonCancelar)
  );
  return fila;
}

/* ---------- Cierre: cuadre de efectivo y transferencia ---------- */

function crearFilaLedger(tipo, nota, monto, clase = "") {
  const fila = document.createElement("div");
  fila.className = "fila-ledger";
  const celdas = [
    ["fila-tipo", tipo],
    ["fila-nota", nota],
    [`fila-monto ${clase}`.trim(), monto < 0 ? `− ${formatearMoneda(-monto)}` : formatearMoneda(monto)]
  ];
  for (const [claseCelda, texto] of celdas) {
    const span = document.createElement("span");
    span.className = claseCelda;
    span.textContent = texto;
    fila.appendChild(span);
  }
  return fila;
}

function crearSubtituloLedger(texto) {
  const titulo = document.createElement("p");
  titulo.className = "ledger-subtitulo";
  titulo.textContent = texto;
  return titulo;
}

// Filas del cuadre. Sin el gasto de Temu (todavía no escrito) solo muestra lo cobrado.
function llenarCuadre(cont, c, totalGastadoTemu, conGasto) {
  cont.innerHTML = "";
  const filas = [
    crearFilaLedger("Cobrado en efectivo", "", c.efectivo),
    crearFilaLedger("Cobrado por transferencia", "", c.transferencia)
  ];
  if (c.pendiente) filas.push(crearFilaLedger("Pendiente por cobrar", "", c.pendiente, "pendiente"));
  filas.push(crearFilaLedger("Total cobrado", "", c.totalCobrado));
  if (!conGasto) {
    if (c.costoPersonal) filas.push(crearFilaLedger("Compras personales", "", c.costoPersonal, "rust"));
    cont.append(...filas);
    return;
  }

  filas.push(crearFilaLedger("Gastado en Temu", "", totalGastadoTemu));
  if (c.costoPersonal) {
    filas.push(crearFilaLedger("Compras personales", "", -c.costoPersonal, "rust"));
  }
  filas.push(
    crearFilaLedger("Costo de reventa", "", c.costoReventa, "rust"),
    crearFilaLedger("Ganancia", "", c.ganancia, c.ganancia < 0 ? "rust" : "gold")
  );

  filas.push(crearSubtituloLedger("Distribución"));
  if (c.recuperaTransferencia) {
    filas.push(crearFilaLedger("Reembolso por transferencia", "", c.recuperaTransferencia));
  }
  filas.push(crearFilaLedger("Reembolso en efectivo", "", c.recuperaEfectivo));
  if (c.faltaRecuperar) {
    filas.push(crearFilaLedger("Por recuperar", "", c.faltaRecuperar, "rust"));
  }
  filas.push(crearFilaLedger("Al Fondo · Efectivo", "", c.gananciaEnEfectivo, "gold"));
  if (c.gananciaEnCuenta) {
    filas.push(crearFilaLedger("Al Fondo · Banco", "", c.gananciaEnCuenta, "gold"));
  }
  if (c.gananciaPendiente) {
    filas.push(crearFilaLedger("Ganancia por cobrar", "", c.gananciaPendiente, "pendiente"));
  }
  cont.append(...filas);
}

function leerTotalTemu() {
  const valor = document.getElementById("input-total-temu").value;
  const total = Number(valor);
  return valor !== "" && Number.isFinite(total) && total >= 0 ? total : null;
}

function renderResumenCierre(lineas) {
  const totalTemu = leerTotalTemu();
  llenarCuadre(document.getElementById("resumen-cierre"),
    calcularCuadre(lineas, totalTemu ?? 0), totalTemu, totalTemu !== null);
}

function renderResultadoCierre(pedido) {
  const cont = document.getElementById("resultado-cierre");
  if (pedido.cuadre) {
    llenarCuadre(cont, pedido.cuadre, pedido.totalGastadoTemu, true);
    return;
  }
  // Pedidos cerrados antes de existir la forma de pago: solo el resultado.
  cont.innerHTML = "";
  cont.append(
    crearFilaLedger("Total cobrado", "", pedido.totalCobrado),
    crearFilaLedger("Costo de reventa", "", pedido.totalGastadoTemu - (pedido.costoPersonalTotal || 0), "rust"),
    crearFilaLedger("Ganancia", "", pedido.ganancia, "gold")
  );
}

async function manejarCerrarPedido(e) {
  e.preventDefault();
  const error = document.getElementById("error-cierre");
  const boton = document.getElementById("boton-cerrar-pedido");
  const totalTemu = leerTotalTemu();
  error.textContent = "";
  if (totalTemu === null) {
    error.textContent = "Escribe cuánto gastaste en Temu.";
    return;
  }

  const c = calcularCuadre(lineasCache, totalTemu);
  const avisoPendiente = c.pendiente
    ? `\n\nOjo: todavía hay ${formatearMoneda(c.pendiente)} sin pagar. Se cuentan en la ganancia como si ya estuvieran cobrados.`
    : "";
  if (!confirm(`¿Cerrar este pedido con una ganancia de ${formatearMoneda(c.ganancia)}? Ya no vas a poder editar sus líneas.${avisoPendiente}`)) return;

  boton.disabled = true;
  boton.textContent = "Cerrando…";
  try {
    await cerrarPedido(pedidoId, totalTemu);
    formCierreAbierto = false;
    await cargarDetalle();
  } catch (err) {
    console.error("Error cerrando el pedido:", err);
    error.textContent = "No se pudo cerrar el pedido. Revisa tu conexión e inténtalo de nuevo.";
  } finally {
    boton.disabled = false;
    boton.textContent = "Cerrar pedido";
  }
}

// Para corregir un cierre mal hecho: quita su ganancia del Fondo y lo deja abierto.
async function manejarReabrirPedido() {
  const ganancia = pedidoActual?.ganancia;
  if (!confirm(`¿Reabrir este pedido? Se quitará su ganancia (${formatearMoneda(ganancia)}) del Fondo. Cuando lo corrijas, ciérralo otra vez.`)) return;

  const boton = document.getElementById("boton-reabrir-pedido");
  boton.disabled = true;
  boton.textContent = "Reabriendo…";
  try {
    await reabrirPedido(pedidoId);
    document.getElementById("input-total-temu").value = "";
    await cargarDetalle();
  } catch (err) {
    console.error("Error reabriendo el pedido:", err);
    mostrarAviso("No se pudo reabrir el pedido. Revisa tu conexión e inténtalo de nuevo.");
  } finally {
    boton.disabled = false;
    boton.textContent = "Reabrir pedido";
  }
}

/* ============================================================ */
if (pedidoId) {
  iniciarVistaDetalle();
} else {
  iniciarVistaLista();
}
