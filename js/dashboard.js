import { listarPedidosConResumen, listarMovimientos } from "./db.js";
import { calcularSaldos, crearFilaMovimiento } from "./movimientos.js";
import { crearTablaPedidos, calcularDeudores, crearTablaDeudores } from "./tablas-pedidos.js";

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

function renderMovimientos(movimientos) {
  const cont = document.getElementById("lista-movimientos");
  cont.innerHTML = "";

  if (movimientos.length === 0) {
    cont.innerHTML = '<p class="vacio">Sin movimientos.</p>';
    return;
  }

  for (const m of movimientos.slice(0, 8)) {
    cont.appendChild(crearFilaMovimiento(m));
  }
}

function renderPedidosAbiertos(pedidos) {
  const cont = document.getElementById("lista-pedidos-abiertos");
  cont.innerHTML = "";
  if (pedidos.length === 0) {
    cont.innerHTML = '<p class="vacio">Sin pedidos abiertos.</p>';
    return;
  }
  cont.appendChild(crearTablaPedidos(pedidos, { completa: false }));
}

function renderDeudores(pedidos) {
  const cont = document.getElementById("lista-deudores");
  cont.innerHTML = "";
  const deudores = calcularDeudores(pedidos);
  if (deudores.length === 0) {
    cont.innerHTML = '<p class="vacio">Nadie debe.</p>';
    return;
  }
  cont.appendChild(crearTablaDeudores(deudores));
}

async function cargarDashboard() {
  const [pedidos, movimientos] = await Promise.all([listarPedidosConResumen(), listarMovimientos()]);

  const saldos = calcularSaldos(movimientos);
  document.getElementById("saldo-fondo").textContent = formatearMoneda(saldos.total);
  document.getElementById("saldo-efectivo").textContent = formatearMoneda(saldos.efectivo);
  document.getElementById("saldo-banco").textContent = formatearMoneda(saldos.banco);

  const gananciaAcumulada = movimientos
    .filter(m => m.tipo === "ganancia")
    .reduce((suma, m) => suma + m.monto, 0);
  document.getElementById("ganancia-acumulada").textContent = formatearMoneda(gananciaAcumulada);

  const pedidosAbiertos = pedidos.filter(p => p.estado === "abierto");
  document.getElementById("pedidos-abiertos").textContent = pedidosAbiertos.length;

  // Pagos pendientes: sale del resumen guardado en cada pedido,
  // sin leer las líneas de todos los pedidos.
  const pendientes = pedidos.reduce((s, p) => s + p.resumen.pagosPendientes, 0);
  document.getElementById("pagos-pendientes").textContent = pendientes;

  renderPedidosAbiertos(pedidosAbiertos);
  renderDeudores(pedidos);
  renderMovimientos(movimientos);
}

cargarDashboard().catch(err => {
  console.error("Error cargando el dashboard:", err);
});
