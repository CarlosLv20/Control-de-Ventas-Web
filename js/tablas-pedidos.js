// Tablas de pedidos y de saldos por cliente. Las usan la lista de Pedidos y
// el Resumen. Todo sale del resumen guardado en cada pedido, sin leer líneas.
import { crearCelda } from "./comun.js";

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

function formatearFechaCorta(fecha) {
  if (!fecha || !fecha.toDate) return "";
  return fecha.toDate().toLocaleDateString("es-SV", { day: "numeric", month: "short", year: "numeric" });
}

function plural(n, singular, varios) {
  return `${n} ${n === 1 ? singular : varios}`;
}

function crearEnlace(texto, href) {
  const a = document.createElement("a");
  a.href = href;
  a.className = "enlace-nombre";
  a.textContent = texto;
  return a;
}

function crearEncabezado(columnas) {
  const thead = document.createElement("thead");
  const fila = document.createElement("tr");
  for (const [texto, clase] of columnas) {
    const th = document.createElement("th");
    if (clase) th.className = clase;
    th.textContent = texto;
    fila.appendChild(th);
  }
  thead.appendChild(fila);
  return thead;
}

// Toda la fila abre su destino, no solo el enlace.
function hacerFilaNavegable(fila, href) {
  fila.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    location.href = href;
  });
}

function cerrado(p) {
  return p.estado === "cerrado";
}

function crearEstadoPedido(p) {
  const etiqueta = document.createElement("span");
  etiqueta.className = `estado-pedido ${cerrado(p) ? "cerrado" : "abierto"}`;
  etiqueta.textContent = cerrado(p) ? "Cerrado" : "Abierto";
  return etiqueta;
}

function crearCeldaPorCobrar(monto) {
  return monto
    ? crearCelda("num por-cobrar", formatearMoneda(monto))
    : crearCelda("num al-dia", "—");
}

function crearCeldaGanancia(p) {
  if (!cerrado(p)) return crearCelda("num sin-dato ganancia", "—");
  const ganancia = Number(p.ganancia) || 0;
  return crearCelda(`num ganancia ${ganancia < 0 ? "rust" : "gold"}`, formatearMoneda(ganancia));
}

// Pedidos: Pedido · Fecha · Clientes · Unid. · Vendido · Por cobrar [· Ganancia · Estado]
// completa = false deja solo lo necesario para los pedidos abiertos del Resumen.
export function crearTablaPedidos(pedidos, { completa = true } = {}) {
  const tabla = document.createElement("table");
  tabla.className = "tabla-pedido tabla-resumen tabla-pedidos";

  const columnas = [
    ["Pedido"], ["Fecha"], ["Clientes", "num"], ["Unid.", "num"],
    ["Vendido", "num"], ["Por cobrar", "num"]
  ];
  if (completa) columnas.push(["Ganancia", "num"], ["Estado"]);
  tabla.appendChild(crearEncabezado(columnas));

  const cuerpo = document.createElement("tbody");
  for (const p of pedidos) {
    const r = p.resumen || {};
    const href = `pedidos.html?id=${p.id}`;
    const clientes = Object.keys(r.clientes || {}).length;
    const unidades = r.unidades || 0;

    const fila = document.createElement("tr");
    fila.className = "fila-resumen";
    hacerFilaNavegable(fila, href);

    const nombre = crearCelda("principal", crearEnlace(`Pedido ${p.numero}`, href));
    if (completa) nombre.append(" ", crearEstadoPedido(p));
    const detalle = [formatearFechaCorta(p.fecha), plural(clientes, "cliente", "clientes"), plural(unidades, "unidad", "unidades")]
      .filter(Boolean).join(" · ");

    fila.append(
      nombre,
      crearCelda("fecha", formatearFechaCorta(p.fecha)),
      crearCelda("num clientes", String(clientes)),
      crearCelda("num unidades", String(unidades)),
      crearCelda("num vendido", formatearMoneda(r.totalCobrado)),
      crearCeldaPorCobrar(r.porCobrar),
      crearCelda("detalle-movil", detalle)
    );
    if (completa) {
      const estado = crearCelda("estado-col");
      estado.appendChild(crearEstadoPedido(p));
      fila.append(crearCeldaGanancia(p), estado);
    }
    cuerpo.appendChild(fila);
  }
  tabla.appendChild(cuerpo);

  // Pie: totales de todos los pedidos de la tabla.
  const suma = (f) => pedidos.reduce((s, p) => s + (Number(f(p)) || 0), 0);
  const pie = document.createElement("tfoot");
  const filaPie = document.createElement("tr");
  const etiqueta = crearCelda("", plural(pedidos.length, "pedido", "pedidos"));
  etiqueta.colSpan = 4;
  filaPie.append(
    etiqueta,
    crearCelda("num vendido", formatearMoneda(suma(p => p.resumen?.totalCobrado))),
    crearCeldaPorCobrar(suma(p => p.resumen?.porCobrar))
  );
  if (completa) {
    filaPie.append(crearCelda("num ganancia gold", formatearMoneda(suma(p => cerrado(p) ? p.ganancia : 0))), crearCelda());
  }
  pie.appendChild(filaPie);
  tabla.appendChild(pie);
  return tabla;
}

// Quién debe, sumando lo pendiente de cada cliente en todos los pedidos.
export function calcularDeudores(pedidos) {
  const porCliente = new Map();
  for (const p of pedidos) {
    for (const [id, c] of Object.entries(p.resumen?.clientes || {})) {
      if (!c.pendiente) continue;
      const d = porCliente.get(id) || { id, nombre: c.nombre, debe: 0, pedidos: 0 };
      d.debe += c.pendiente;
      d.pedidos += 1;
      porCliente.set(id, d);
    }
  }
  return [...porCliente.values()]
    .map(d => ({ ...d, debe: Math.round(d.debe * 100) / 100 }))
    .sort((a, b) => b.debe - a.debe);
}

// Lo que debe, con el atajo "Cobrar": abre su ficha con el pago listo.
export function crearEnlaceCobrar(clienteId) {
  const a = document.createElement("a");
  a.href = `cliente.html?id=${encodeURIComponent(clienteId)}&cobrar=1`;
  a.className = "enlace-cobrar";
  a.textContent = "Cobrar";
  return a;
}

function crearCeldaDebeConCobrar(d) {
  const celda = crearCelda("num por-cobrar", formatearMoneda(d.debe));
  celda.appendChild(crearEnlaceCobrar(d.id));
  return celda;
}

// Cliente · Pedidos · Debe
export function crearTablaDeudores(deudores) {
  const tabla = document.createElement("table");
  tabla.className = "tabla-pedido tabla-resumen tabla-deudores";
  tabla.appendChild(crearEncabezado([["Cliente"], ["Pedidos", "num"], ["Debe", "num"]]));

  const cuerpo = document.createElement("tbody");
  for (const d of deudores) {
    const href = `cliente.html?id=${d.id}`;
    const fila = document.createElement("tr");
    fila.className = "fila-resumen";
    hacerFilaNavegable(fila, href);
    fila.append(
      crearCelda("principal", crearEnlace(d.nombre || "Sin nombre", href)),
      crearCelda("num pedidos", String(d.pedidos)),
      crearCeldaDebeConCobrar(d),
      crearCelda("detalle-movil", plural(d.pedidos, "pedido", "pedidos"))
    );
    cuerpo.appendChild(fila);
  }
  tabla.appendChild(cuerpo);

  const pie = document.createElement("tfoot");
  const filaPie = document.createElement("tr");
  const etiqueta = crearCelda("", plural(deudores.length, "cliente", "clientes"));
  etiqueta.colSpan = 2;
  filaPie.append(etiqueta, crearCelda("num por-cobrar", formatearMoneda(deudores.reduce((s, d) => s + d.debe, 0))));
  pie.appendChild(filaPie);
  tabla.appendChild(pie);
  return tabla;
}
