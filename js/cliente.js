import {
  obtenerCliente, listarComprasCliente, listarCobrosCliente, leerSaldoFavor,
  anularCobro, anularPagosDirectos
} from "./db.js";
import { icono } from "./iconos.js";
import { calcularCuadre, etiquetaPago, esPagoDirecto } from "./cuadre.js";
import { crearCelda, mostrarAviso, AVISO_CONEXION } from "./comun.js";
import { crearFormularioCobro, textoCobroRegistrado } from "./formulario-cobro.js";
import { numeroRecibo, resumenCobro, generarReciboCobro } from "./recibo-cobro.js";

const params = new URLSearchParams(location.search);
const clienteId = params.get("id");
// cliente.html?id=…&cobrar=1 (botón "Cobrar" de Resumen y Clientes): abre el cobro con todo lo pendiente.
let prellenarCobro = params.get("cobrar") === "1";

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

  const [compras, cobros] = await Promise.all([listarComprasCliente(clienteId), listarCobrosCliente(clienteId)]);

  const totalComprado = compras.reduce((s, c) => s + c.total, 0);
  const totalPendiente = compras.reduce((s, c) => s + c.pendiente, 0);
  document.getElementById("total-comprado").textContent = formatearMoneda(totalComprado);
  document.getElementById("total-pagado").textContent = formatearMoneda(totalComprado - totalPendiente);
  const pendiente = document.getElementById("total-pendiente");
  pendiente.textContent = formatearMoneda(totalPendiente);
  pendiente.classList.toggle("pendiente", totalPendiente > 0);

  const saldo = leerSaldoFavor(cliente);
  const totalSaldo = Math.round((saldo.transferencia + saldo.efectivo) * 100) / 100;
  const saldoFavor = document.getElementById("saldo-favor");
  saldoFavor.hidden = totalSaldo <= 0;
  saldoFavor.textContent = `Saldo a favor: ${formatearMoneda(totalSaldo)}`;

  renderPedidosCliente(cliente, compras);
  renderCobro(cliente, compras);
  renderCobros(cliente, cobros, compras);
}

// ---------- Registrar cobro ----------
function renderCobro(cliente, compras) {
  const bloque = document.getElementById("bloque-cobro");
  const cont = document.getElementById("contenedor-cobro");
  const formulario = crearFormularioCobro({
    cliente,
    compras,
    alGuardar: async (cobro) => {
      document.getElementById("ok-cobro").textContent = textoCobroRegistrado(cobro);
      await cargarFicha();
    }
  });
  cont.innerHTML = "";
  cont.appendChild(formulario.elemento);
  bloque.hidden = !formulario.hayPendientes;

  if (prellenarCobro && formulario.hayPendientes) {
    formulario.llenarTodo();
    bloque.scrollIntoView({ block: "start" });
    formulario.enfocar();
  }
  prellenarCobro = false;
}

// ---------- Historial de cobros ----------
// Los cobros con su número de recibo, y los pagos marcados sin cobro (los de
// antes de existir los cobros, o marcados al registrar el producto),
// agrupados por pedido y forma de pago. Los dos se pueden anular.
function filaDeCobro(c, cliente) {
  const { detalle, forma } = resumenCobro(c);
  return {
    recibo: numeroRecibo(c.numero),
    fecha: c.fecha,
    detalle,
    forma,
    monto: c.total,
    anulado: !!c.anulado,
    pdf: () => generarReciboCobro(c, cliente),
    pregunta: `¿Anular el cobro ${numeroRecibo(c.numero)} de ${formatearMoneda(c.total)}? Los productos vuelven a quedar como estaban antes.`,
    anular: () => anularCobro(c.id)
  };
}

function filasDePagosDirectos(compras) {
  const filas = [];
  for (const c of compras) {
    const porForma = {};
    for (const l of c.lineas.filter(esPagoDirecto)) {
      const forma = l.metodoPago === "transferencia" ? "transferencia" : "efectivo";
      (porForma[forma] ||= []).push(l);
    }
    for (const [forma, lineas] of Object.entries(porForma)) {
      const monto = Math.round(lineas.reduce((s, l) => s + (Number(l.precioCobrado) || 0), 0) * 100) / 100;
      const productos = `${lineas.length} ${lineas.length === 1 ? "producto" : "productos"}`;
      filas.push({
        recibo: "—",
        fecha: c.pedido.fecha,
        detalle: `Pedido ${c.pedido.numero} · ${productos}`,
        forma: forma === "transferencia" ? "Transferencia" : "Efectivo",
        monto,
        anulado: false,
        pregunta: `¿Marcar como pendientes los ${productos} pagados en ${forma} del pedido ${c.pedido.numero}?`,
        anular: () => anularPagosDirectos(c.pedido.id, lineas.map(l => l.id))
      });
    }
  }
  return filas;
}

function milisegundos(fecha) {
  return fecha?.toMillis ? fecha.toMillis() : (fecha?.toDate ? fecha.toDate().getTime() : Date.now());
}

function renderCobros(cliente, cobros, compras) {
  const bloque = document.getElementById("bloque-cobros");
  const cont = document.getElementById("lista-cobros");
  const filas = [...cobros.map(c => filaDeCobro(c, cliente)), ...filasDePagosDirectos(compras)]
    .sort((a, b) => milisegundos(b.fecha) - milisegundos(a.fecha));
  bloque.hidden = filas.length === 0;
  cont.innerHTML = "";
  if (!filas.length) return;

  const tabla = document.createElement("table");
  tabla.className = "tabla-pedido tabla-cobros";
  tabla.innerHTML = `<thead><tr><th>Recibo</th><th>Fecha</th><th>Aplicado a</th><th>Forma</th><th class="num">Monto</th><th></th></tr></thead>`;
  const cuerpo = document.createElement("tbody");
  for (const f of filas) {
    const fila = document.createElement("tr");
    fila.className = `fila-cobro${f.anulado ? " anulado" : ""}`;
    if (f.recibo === "—") fila.title = "Pagado en el pedido, sin recibo";

    const accion = crearCelda("acciones");
    if (f.pdf) {
      const pdf = document.createElement("button");
      pdf.type = "button";
      pdf.className = "boton-mini";
      pdf.innerHTML = `${icono("recibo")} PDF`;
      pdf.title = `Recibo ${f.recibo} en PDF`;
      pdf.addEventListener("click", f.pdf);
      accion.appendChild(pdf);
    }
    if (f.anulado) {
      const etiqueta = document.createElement("span");
      etiqueta.className = "etiqueta-anulado";
      etiqueta.textContent = "Anulado";
      accion.appendChild(etiqueta);
    } else {
      const boton = document.createElement("button");
      boton.type = "button";
      boton.className = "boton-mini peligro";
      boton.textContent = "Anular";
      boton.addEventListener("click", async () => {
        if (!confirm(f.pregunta)) return;
        boton.disabled = true;
        try {
          await f.anular();
          document.getElementById("ok-cobro").textContent = "";
          await cargarFicha();
        } catch (err) {
          console.error("Error anulando:", err);
          mostrarAviso(/cerrado|saldo/.test(err.message) ? `${err.message}.` : AVISO_CONEXION);
          boton.disabled = false;
        }
      });
      accion.appendChild(boton);
    }

    fila.append(
      crearCelda("recibo", f.recibo),
      crearCelda("fecha", formatearFechaCorta(f.fecha)),
      crearCelda("detalle", f.detalle),
      crearCelda("forma", f.forma),
      crearCelda("num monto", formatearMoneda(f.monto)),
      accion
    );
    cuerpo.appendChild(fila);
  }
  tabla.appendChild(cuerpo);
  cont.appendChild(tabla);
}

function pagoLinea(l) {
  return etiquetaPago(l);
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
    if (pago.detalle) etiqueta.title = pago.detalle;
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

cargarFicha().catch(err => {
  console.error("Error cargando la ficha:", err);
  mostrarAviso("No se pudo cargar el cliente. Revisa tu conexión.");
});
