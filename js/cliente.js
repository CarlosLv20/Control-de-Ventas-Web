import { obtenerCliente, listarComprasCliente } from "./db.js";
import { icono } from "./iconos.js";
import { calcularCuadre, metodoPagoLinea } from "./cuadre.js";

const params = new URLSearchParams(location.search);
const clienteId = params.get("id");

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

// Las líneas registradas antes de agregar la cantidad no la tienen: valen como 1.
function cantidadLinea(l) {
  return Number(l.cantidad) || 1;
}

function unitarioLinea(l) {
  return l.precioUnitario != null
    ? Number(l.precioUnitario)
    : (Number(l.precioCobrado) || 0) / cantidadLinea(l);
}

function formatearFecha(timestamp) {
  if (!timestamp || !timestamp.toDate) return "";
  return timestamp.toDate().toLocaleDateString("es-SV", { year: "numeric", month: "long", day: "numeric" });
}

async function cargarFicha() {
  if (!clienteId) {
    document.getElementById("nombre-cliente").textContent = "Cliente no especificado";
    return;
  }

  const cliente = await obtenerCliente(clienteId);
  if (!cliente) {
    document.getElementById("nombre-cliente").textContent = "Cliente no encontrado";
    return;
  }

  document.getElementById("nombre-cliente").textContent = cliente.nombre;
  document.getElementById("telefono-cliente").textContent = cliente.telefono || "";

  const compras = await listarComprasCliente(clienteId);

  const totalComprado = compras.reduce((s, c) => s + c.total, 0);
  const totalPendiente = compras.reduce((s, c) => s + c.pendiente, 0);
  document.getElementById("total-comprado").textContent = formatearMoneda(totalComprado);
  document.getElementById("total-pendiente").textContent = formatearMoneda(totalPendiente);

  renderPedidosCliente(cliente, compras);
}

// Cómo se pagó cada producto: mismos nombres y colores que en Pedidos.
const PAGO = {
  efectivo: { texto: "Efectivo", corto: "Efectivo", clase: "pagado" },
  transferencia: { texto: "Transferencia", corto: "Transf.", clase: "pagado transferencia" },
  pendiente: { texto: "Pendiente", corto: "Pendiente", clase: "pendiente" }
};

function pagoLinea(l) {
  return PAGO[metodoPagoLinea(l) || "pendiente"];
}

function textoProducto(l) {
  const cantidad = cantidadLinea(l);
  return cantidad > 1
    ? `${l.producto} (${cantidad} × ${formatearMoneda(unitarioLinea(l))})`
    : l.producto;
}

// "Efectivo $23.50 · Transferencia $8.50": solo lo que tenga monto.
function textoFormasPago(c) {
  return [
    ["Efectivo", c.efectivo],
    ["Transferencia", c.transferencia],
    ["Pendiente", c.pendiente]
  ].filter(([, monto]) => monto).map(([nombre, monto]) => `${nombre} ${formatearMoneda(monto)}`).join(" · ");
}

function crearFila(tipo, contenidoNota, monto, claseMonto = "") {
  const fila = document.createElement("div");
  fila.className = "fila-ledger";
  const celdaTipo = document.createElement("span");
  celdaTipo.className = "fila-tipo";
  celdaTipo.textContent = tipo;
  const celdaNota = document.createElement("span");
  celdaNota.className = "fila-nota";
  if (contenidoNota) celdaNota.appendChild(contenidoNota);
  const celdaMonto = document.createElement("span");
  celdaMonto.className = `fila-monto ${claseMonto}`.trim();
  celdaMonto.textContent = formatearMoneda(monto);
  fila.append(celdaTipo, celdaNota, celdaMonto);
  return fila;
}

function renderPedidosCliente(cliente, compras) {
  const cont = document.getElementById("lista-pedidos-cliente");
  cont.innerHTML = "";

  if (compras.length === 0) {
    cont.innerHTML = '<p class="vacio">Sin compras registradas.</p>';
    return;
  }

  for (const c of compras) {
    const bloque = document.createElement("div");
    bloque.className = "compra-pedido";

    const titulo = document.createElement("h3");
    titulo.className = "compra-pedido-titulo";
    titulo.textContent = `Pedido ${c.pedido.numero}`;
    const estado = document.createElement("span");
    estado.className = "compra-pedido-estado";
    estado.textContent = c.pedido.estado === "cerrado" ? "Cerrado" : "Abierto";
    titulo.append(" ", estado);
    bloque.appendChild(titulo);

    const ledger = document.createElement("div");
    ledger.className = "ledger";
    for (const l of c.lineas) {
      const pago = pagoLinea(l);
      const etiqueta = document.createElement("span");
      etiqueta.className = `estado-pago ${pago.clase}`;
      etiqueta.textContent = pago.texto;
      ledger.appendChild(crearFila(textoProducto(l), etiqueta, l.precioCobrado, "gold"));
    }
    ledger.appendChild(crearFila("Subtotal", null, c.total));

    const formas = textoFormasPago(calcularCuadre(c.lineas, 0));
    if (formas) {
      const detalle = document.createElement("p");
      detalle.className = "compra-formas-pago";
      detalle.textContent = formas;
      ledger.appendChild(detalle);
    }
    bloque.appendChild(ledger);

    const botonRecibo = document.createElement("button");
    botonRecibo.type = "button";
    botonRecibo.className = "boton secundario";
    botonRecibo.innerHTML = `${icono("recibo")} Recibo PDF`;
    botonRecibo.addEventListener("click", () => generarRecibo(cliente, c));
    bloque.appendChild(botonRecibo);

    cont.appendChild(bloque);
  }
}

function generarRecibo(cliente, compra) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const pagos = calcularCuadre(compra.lineas, 0);

  const margen = 56;
  const derecha = 540;
  let y = 70;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Control de Ventas", margen, y);

  y += 20;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(`Recibo · Pedido ${compra.pedido.numero}`, margen, y);

  y += 30;
  doc.text(`Cliente: ${cliente.nombre}`, margen, y);
  if (cliente.telefono) {
    y += 16;
    doc.text(`Teléfono: ${cliente.telefono}`, margen, y);
  }
  y += 16;
  const fechaPedido = formatearFecha(compra.pedido.fecha);
  doc.text(`${fechaPedido ? `Pedido: ${fechaPedido}   ·   ` : ""}Emitido: ${new Date().toLocaleDateString("es-SV")}`, margen, y);

  // Columnas: producto | cant. | pago | p. unitario | total
  const col = { cant: 300, pago: 330, unit: 460, total: derecha };

  y += 30;
  doc.setFont("helvetica", "bold");
  doc.text("Producto", margen, y);
  doc.text("Cant.", col.cant, y, { align: "center" });
  doc.text("Pago", col.pago, y);
  doc.text("P. unitario", col.unit, y, { align: "right" });
  doc.text("Total", col.total, y, { align: "right" });
  doc.setLineWidth(0.5);
  doc.line(margen, y + 6, derecha, y + 6);

  y += 22;
  doc.setFont("helvetica", "normal");
  for (const l of compra.lineas) {
    // Los nombres largos siguen en la línea de abajo en lugar de cortarse.
    const renglones = doc.splitTextToSize(l.producto, 215);
    doc.text(renglones, margen, y);
    doc.text(String(cantidadLinea(l)), col.cant, y, { align: "center" });
    doc.text(pagoLinea(l).corto, col.pago, y);
    doc.text(formatearMoneda(unitarioLinea(l)), col.unit, y, { align: "right" });
    doc.text(formatearMoneda(l.precioCobrado), col.total, y, { align: "right" });
    y += 20 + (renglones.length - 1) * 13;
  }

  y += 6;
  doc.line(margen, y, derecha, y);
  y += 22;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Total", margen, y);
  doc.text(formatearMoneda(compra.total), col.total, y, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  for (const [nombre, monto] of [
    ["Pagado en efectivo", pagos.efectivo],
    ["Pagado por transferencia", pagos.transferencia]
  ]) {
    if (!monto) continue;
    y += 18;
    doc.text(nombre, margen, y);
    doc.text(formatearMoneda(monto), col.total, y, { align: "right" });
  }

  y += 24;
  doc.setFont("helvetica", "bold");
  if (compra.pendiente > 0) {
    doc.setTextColor(180, 60, 40);
    doc.text("Pendiente", margen, y);
    doc.text(formatearMoneda(compra.pendiente), col.total, y, { align: "right" });
  } else {
    doc.setTextColor(39, 120, 70);
    doc.text("Saldo", margen, y);
    doc.text("Pagado", col.total, y, { align: "right" });
  }
  doc.setTextColor(0, 0, 0);

  const nombreArchivo = `recibo-pedido-${compra.pedido.numero}-${cliente.nombre.replace(/\s+/g, "-")}.pdf`;
  doc.save(nombreArchivo);
}

cargarFicha();
