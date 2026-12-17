// Textos de un cobro (número de recibo, forma, a qué se aplicó) y su recibo
// en PDF. Se usan en la ficha del cliente y en la página Cobros.

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

function redondear(valor) {
  return Math.round(valor * 100) / 100;
}

export function numeroRecibo(n) {
  return "#" + String(n).padStart(4, "0");
}

export function textoForma(transferencia, efectivo) {
  if (transferencia > 0 && efectivo > 0) return `Transf. ${formatearMoneda(transferencia)} · Efect. ${formatearMoneda(efectivo)}`;
  if (transferencia > 0) return "Transferencia";
  if (efectivo > 0) return "Efectivo";
  return "";
}

// Cuánto saldo a favor usó el cobro y cuánto dejó.
export function saldoDelCobro(c) {
  const antes = c.saldoAntes || { transferencia: 0, efectivo: 0 };
  const despues = c.saldoDespues || antes;
  return {
    usado: redondear(Math.max(0, antes.transferencia - despues.transferencia) + Math.max(0, antes.efectivo - despues.efectivo)),
    aFavor: redondear(Math.max(0, despues.transferencia - antes.transferencia) + Math.max(0, despues.efectivo - antes.efectivo))
  };
}

// "Pedido 2, 3 · $4.00 a favor" y "Transf. $15.00 · Efect. $11.00 + saldo $4.00".
export function resumenCobro(c) {
  const pedidos = [...new Set((c.aplicaciones || []).map(a => a.pedidoNumero).filter(x => x != null))];
  const { usado, aFavor } = saldoDelCobro(c);
  const detalle = [pedidos.length ? `Pedido ${pedidos.join(", ")}` : "", aFavor > 0 ? `${formatearMoneda(aFavor)} a favor` : ""]
    .filter(Boolean).join(" · ") || "Saldo a favor";
  const forma = [textoForma(c.transferencia, c.efectivo), usado > 0 ? `saldo ${formatearMoneda(usado)}` : ""]
    .filter(Boolean).join(" + ");
  return { detalle, forma };
}

function formatearFecha(timestamp) {
  if (!timestamp || !timestamp.toDate) return "";
  return timestamp.toDate().toLocaleDateString("es-SV", { year: "numeric", month: "long", day: "numeric" });
}

// cliente es opcional: si se tiene, agrega el teléfono.
export function generarReciboCobro(cobro, cliente = null) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const margen = 56;
  const derecha = 540;
  const nombre = cliente?.nombre || cobro.clienteNombre || "";
  let y = 70;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Control de Ventas", margen, y);
  doc.setFontSize(13);
  doc.text(`Recibo ${numeroRecibo(cobro.numero)}`, derecha, y, { align: "right" });

  y += 20;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text("Recibo de cobro", margen, y);
  if (cobro.anulado) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(180, 60, 40);
    doc.text("ANULADO", derecha, y, { align: "right" });
    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "normal");
  }

  y += 30;
  doc.text(`Cliente: ${nombre}`, margen, y);
  if (cliente?.telefono) {
    y += 16;
    doc.text(`Teléfono: ${cliente.telefono}`, margen, y);
  }
  y += 16;
  doc.text(`Fecha: ${formatearFecha(cobro.fecha) || new Date().toLocaleDateString("es-SV")}`, margen, y);

  // Columnas: pedido | producto | transferencia | efectivo | total
  const col = { producto: 120, transf: 400, efect: 470, total: derecha };
  y += 30;
  doc.setFont("helvetica", "bold");
  doc.text("Pedido", margen, y);
  doc.text("Producto", col.producto, y);
  doc.text("Transf.", col.transf, y, { align: "right" });
  doc.text("Efectivo", col.efect, y, { align: "right" });
  doc.text("Total", col.total, y, { align: "right" });
  doc.setLineWidth(0.5);
  doc.line(margen, y + 6, derecha, y + 6);

  y += 22;
  doc.setFont("helvetica", "normal");
  const aplicaciones = cobro.aplicaciones || [];
  if (aplicaciones.length === 0) {
    doc.text("Queda como saldo a favor.", margen, y);
    y += 20;
  }
  for (const a of aplicaciones) {
    const renglones = doc.splitTextToSize(a.producto || "", 220);
    doc.text(String(a.pedidoNumero ?? ""), margen, y);
    doc.text(renglones, col.producto, y);
    doc.text(a.transferencia ? formatearMoneda(a.transferencia) : "—", col.transf, y, { align: "right" });
    doc.text(a.efectivo ? formatearMoneda(a.efectivo) : "—", col.efect, y, { align: "right" });
    doc.text(formatearMoneda(a.transferencia + a.efectivo), col.total, y, { align: "right" });
    y += 20 + (renglones.length - 1) * 13;
    if (y > 700) { doc.addPage(); y = 70; }
  }

  y += 6;
  doc.line(margen, y, derecha, y);
  const { usado, aFavor } = saldoDelCobro(cobro);
  const filas = [
    ["Recibido por transferencia", cobro.transferencia],
    ["Recibido en efectivo", cobro.efectivo],
    ["Saldo a favor usado", usado],
    ["Queda a favor", aFavor]
  ].filter(([, monto]) => monto > 0);
  for (const [texto, monto] of filas) {
    y += 18;
    doc.text(texto, margen, y);
    doc.text(formatearMoneda(monto), col.total, y, { align: "right" });
  }
  y += 26;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Total recibido", margen, y);
  doc.text(formatearMoneda(cobro.total), col.total, y, { align: "right" });

  const archivo = `recibo-${String(cobro.numero).padStart(4, "0")}-${nombre.replace(/\s+/g, "-")}.pdf`;
  doc.save(archivo);
}
