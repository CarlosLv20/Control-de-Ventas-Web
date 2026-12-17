// Página Cobros: todos los recibos, con lo cobrado por transferencia y en
// efectivo en el periodo elegido. Sirve para cuadrar el día o el banco.
// Los cobros anulados se ven tachados y no suman.
import { listarCobros, anularCobro } from "./db.js";
import { numeroRecibo, resumenCobro, generarReciboCobro } from "./recibo-cobro.js";
import { icono } from "./iconos.js";
import { mostrarAviso, AVISO_CONEXION, crearCelda, normalizarNombre } from "./comun.js";

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

function redondear(valor) {
  return Math.round(valor * 100) / 100;
}

function formatearFechaCorta(fecha) {
  if (!fecha || !fecha.toDate) return "";
  return fecha.toDate().toLocaleDateString("es-SV", { day: "numeric", month: "short", year: "numeric" });
}

const buscador = document.getElementById("buscar-cobro");
const filtroPeriodo = document.getElementById("filtro-periodo");
const filtroForma = document.getElementById("filtro-forma");

const ETIQUETA_PERIODO = { hoy: "Cobrado hoy", semana: "Últimos 7 días", mes: "Cobrado este mes", todo: "Cobrado en total" };

let cobrosCache = [];

function desde(periodo) {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  if (periodo === "hoy") return hoy.getTime();
  if (periodo === "semana") return hoy.getTime() - 6 * 24 * 60 * 60 * 1000;
  if (periodo === "mes") return new Date(hoy.getFullYear(), hoy.getMonth(), 1).getTime();
  return 0;
}

// Un cobro recién guardado puede no tener la fecha del servidor todavía.
function milisegundos(fecha) {
  return fecha?.toMillis ? fecha.toMillis() : Date.now();
}

function pasaFiltros(c) {
  if (milisegundos(c.fecha) < desde(filtroPeriodo.value)) return false;
  const forma = filtroForma.value;
  if (forma && !(Number(c[forma]) > 0)) return false;
  const clave = normalizarNombre(buscador.value);
  if (clave) {
    const texto = normalizarNombre(`${c.clienteNombre || ""} ${numeroRecibo(c.numero)} ${c.numero}`);
    if (!texto.includes(clave)) return false;
  }
  return true;
}

async function cargarCobros() {
  cobrosCache = await listarCobros();
  render();
}

function render() {
  const visibles = cobrosCache.filter(pasaFiltros);
  const validos = visibles.filter(c => !c.anulado);
  const transferencia = redondear(validos.reduce((s, c) => s + (Number(c.transferencia) || 0), 0));
  const efectivo = redondear(validos.reduce((s, c) => s + (Number(c.efectivo) || 0), 0));
  document.getElementById("total-cobrado").textContent = formatearMoneda(transferencia + efectivo);
  document.getElementById("etiqueta-cobrado").textContent = ETIQUETA_PERIODO[filtroPeriodo.value];
  document.getElementById("total-transferencia").textContent = formatearMoneda(transferencia);
  document.getElementById("total-efectivo").textContent = formatearMoneda(efectivo);

  const cont = document.getElementById("lista-cobros");
  cont.innerHTML = "";
  if (cobrosCache.length === 0) {
    cont.innerHTML = '<p class="vacio">Sin cobros.</p>';
    return;
  }
  if (visibles.length === 0) {
    cont.innerHTML = '<p class="vacio">Sin cobros con estos filtros.</p>';
    return;
  }

  const tabla = document.createElement("table");
  tabla.className = "tabla-pedido tabla-cobros con-cliente";
  tabla.innerHTML = `<thead><tr><th>Recibo</th><th>Fecha</th><th>Cliente</th><th>Aplicado a</th><th>Forma</th><th class="num">Monto</th><th></th></tr></thead>`;
  const cuerpo = document.createElement("tbody");
  for (const c of visibles) cuerpo.appendChild(crearFila(c));
  tabla.appendChild(cuerpo);

  const pie = document.createElement("tfoot");
  const filaPie = document.createElement("tr");
  const etiqueta = crearCelda("", `${validos.length} ${validos.length === 1 ? "cobro" : "cobros"}`);
  etiqueta.colSpan = 5;
  filaPie.append(etiqueta, crearCelda("num", formatearMoneda(transferencia + efectivo)), crearCelda());
  pie.appendChild(filaPie);
  tabla.appendChild(pie);
  cont.appendChild(tabla);
}

function crearFila(c) {
  const { detalle, forma } = resumenCobro(c);
  const fila = document.createElement("tr");
  fila.className = `fila-cobro${c.anulado ? " anulado" : ""}`;

  const cliente = document.createElement("a");
  cliente.href = `cliente.html?id=${encodeURIComponent(c.clienteId)}`;
  cliente.className = "enlace-nombre";
  cliente.textContent = c.clienteNombre || "Cliente";

  const acciones = crearCelda("acciones");
  const pdf = document.createElement("button");
  pdf.type = "button";
  pdf.className = "boton-mini";
  pdf.innerHTML = `${icono("recibo")} PDF`;
  pdf.title = `Recibo ${numeroRecibo(c.numero)} en PDF`;
  pdf.addEventListener("click", () => generarReciboCobro(c));
  acciones.appendChild(pdf);

  if (c.anulado) {
    const etiqueta = document.createElement("span");
    etiqueta.className = "etiqueta-anulado";
    etiqueta.textContent = "Anulado";
    acciones.appendChild(etiqueta);
  } else {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "boton-mini peligro";
    boton.textContent = "Anular";
    boton.addEventListener("click", async () => {
      if (!confirm(`¿Anular el cobro ${numeroRecibo(c.numero)} de ${formatearMoneda(c.total)}? Los productos vuelven a quedar como estaban antes.`)) return;
      boton.disabled = true;
      try {
        await anularCobro(c.id);
        await cargarCobros();
      } catch (err) {
        console.error("Error anulando el cobro:", err);
        mostrarAviso(/cerrado|saldo/.test(err.message) ? `${err.message}.` : AVISO_CONEXION);
        boton.disabled = false;
      }
    });
    acciones.appendChild(boton);
  }

  fila.append(
    crearCelda("recibo", numeroRecibo(c.numero)),
    crearCelda("fecha", formatearFechaCorta(c.fecha)),
    crearCelda("cliente", cliente),
    crearCelda("detalle", detalle),
    crearCelda("forma", forma),
    crearCelda("num monto", formatearMoneda(c.total)),
    acciones
  );
  return fila;
}

buscador.addEventListener("input", render);
filtroPeriodo.addEventListener("change", render);
filtroForma.addEventListener("change", render);

cargarCobros().catch(err => {
  console.error("Error cargando los cobros:", err);
  mostrarAviso("No se pudieron cargar los cobros. Revisa tu conexión.");
});
