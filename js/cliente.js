import { obtenerCliente, listarComprasCliente } from "./db.js";
import { icono } from "./iconos.js";
import { calcularCuadre, metodoPagoLinea } from "./cuadre.js";
import { crearCelda } from "./comun.js";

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

function formatearFechaCorta(fecha) {
  if (!fecha || !fecha.toDate) return "";
  return fecha.toDate().toLocaleDateString("es-SV", { day: "numeric", month: "short", year: "numeric" });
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
  document.getElementById("total-pagado").textContent = formatearMoneda(totalComprado - totalPendiente);
  const pendiente = document.getElementById("total-pendiente");
  pendiente.textContent = formatearMoneda(totalPendiente);
  pendiente.classList.toggle("pendiente", totalPendiente > 0);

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

// Producto · Cant. · Precio · Total · Pago, con subtotal y formas de pago en el pie.
function crearTablaCompra(c) {
  const tabla = document.createElement("table");
  tabla.className = "tabla-pedido tabla-compras";

  const thead = document.createElement("thead");
  const encabezado = document.createElement("tr");
  for (const [texto, clase] of [["Producto"], ["Cant.", "num"], ["Precio", "num"], ["Total", "num"], ["Pago"]]) {
    const th = document.createElement("th");
    if (clase) th.className = clase;
    th.textContent = texto;
    encabezado.appendChild(th);
  }
  thead.appendChild(encabezado);
  tabla.appendChild(thead);

  const cuerpo = document.createElement("tbody");
  for (const l of c.lineas) {
    const pago = pagoLinea(l);
    const etiqueta = document.createElement("span");
    etiqueta.className = `estado-pago ${pago.clase}`;
    etiqueta.textContent = pago.texto;
    const cantidad = cantidadLinea(l);

    const fila = document.createElement("tr");
    fila.className = "fila-compra";
    fila.append(
      crearCelda("producto", l.producto),
      crearCelda("num cant", String(cantidad)),
      crearCelda("num unit", formatearMoneda(unitarioLinea(l))),
      crearCelda("num total-linea", formatearMoneda(l.precioCobrado)),
      crearCelda("pago", etiqueta),
      crearCelda("detalle-movil", `${cantidad} × ${formatearMoneda(unitarioLinea(l))}`)
    );
    cuerpo.appendChild(fila);
  }
  tabla.appendChild(cuerpo);

  // Pie: subtotal y cuánto se pagó de cada forma (solo lo que tenga monto).
  const pagos = calcularCuadre(c.lineas, 0);
  const pie = document.createElement("tfoot");
  const filaSubtotal = document.createElement("tr");
  filaSubtotal.className = "fila-subtotal";
  const etiqueta = crearCelda("", "Subtotal");
  etiqueta.colSpan = 3;
  filaSubtotal.append(etiqueta, crearCelda("num", formatearMoneda(c.total)), crearCelda());
  pie.appendChild(filaSubtotal);

  for (const [nombre, monto, clase] of [
    ["Efectivo", pagos.efectivo, ""],
    ["Transferencia", pagos.transferencia, ""],
    ["Pendiente", pagos.pendiente, "pendiente"]
  ]) {
    if (!monto) continue;
    const fila = document.createElement("tr");
    fila.className = `fila-forma-pago ${clase}`.trim();
    const nombreCelda = crearCelda("", nombre);
    nombreCelda.colSpan = 3;
    fila.append(nombreCelda, crearCelda("num", formatearMoneda(monto)), crearCelda());
    pie.appendChild(fila);
  }
  tabla.appendChild(pie);
  return tabla;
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

    const cerrado = c.pedido.estado === "cerrado";
    const titulo = document.createElement("h3");
    titulo.className = "compra-pedido-titulo";
    const enlace = document.createElement("a");
    enlace.href = `pedidos.html?id=${c.pedido.id}`;
    enlace.className = "enlace-nombre";
    enlace.textContent = `Pedido ${c.pedido.numero}`;
    const estado = document.createElement("span");
    estado.className = `estado-pedido ${cerrado ? "cerrado" : "abierto"}`;
    estado.textContent = cerrado ? "Cerrado" : "Abierto";
    titulo.append(enlace, " ", estado);
    const fecha = formatearFechaCorta(c.pedido.fecha);
    if (fecha) {
      const spanFecha = document.createElement("span");
      spanFecha.className = "compra-pedido-fecha";
      spanFecha.textContent = fecha;
      titulo.appendChild(spanFecha);
    }
    bloque.append(titulo, crearTablaCompra(c));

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
