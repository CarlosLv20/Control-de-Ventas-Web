import { listarPedidosConResumen, listarMovimientos } from "./db.js";
import { calcularSaldos, crearFilaMovimiento } from "./movimientos.js";

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

function renderMovimientos(movimientos) {
  const cont = document.getElementById("lista-movimientos");
  cont.innerHTML = "";

  if (movimientos.length === 0) {
    cont.innerHTML = '<p class="vacio">Todavía no hay movimientos registrados en el fondo.</p>';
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
    cont.innerHTML = '<p class="vacio">No hay pedidos abiertos en este momento.</p>';
    return;
  }

  for (const p of pedidos) {
    const fila = document.createElement("a");
    fila.href = `pedidos.html?id=${p.id}`;
    fila.className = "fila-ledger fila-link";
    fila.innerHTML = `
      <span class="fila-tipo">Pedido ${p.numero}</span>
      <span class="fila-nota">Abierto</span>
      <span class="fila-monto"></span>
    `;
    cont.appendChild(fila);
  }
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
  renderMovimientos(movimientos);
}

cargarDashboard().catch(err => {
  console.error("Error cargando el dashboard:", err);
});
