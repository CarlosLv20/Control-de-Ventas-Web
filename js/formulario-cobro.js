// Formulario para registrar un cobro: cuánto llegó por transferencia y
// cuánto en efectivo. El dinero se reparte solo, del producto más antiguo al
// más nuevo, primero la transferencia y después el efectivo. Si no alcanza,
// el último producto queda parcial; si sobra, queda como saldo a favor.
// Se usa en la ficha del cliente (todos sus pedidos abiertos) y en un pedido
// (solo lo de ese cliente en ese pedido).
import { registrarCobro, leerSaldoFavor } from "./db.js";
import { pendienteLinea, pagosLinea, camposDePago, etiquetaPago, repartirCobro } from "./cuadre.js";
import { crearCelda, AVISO_CONEXION } from "./comun.js";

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

function milisegundos(fecha) {
  return fecha?.toMillis ? fecha.toMillis() : (fecha?.toDate ? fecha.toDate().getTime() : 0);
}

let contador = 0;

// cliente: { id, nombre, saldoFavor }. compras: [{ pedido, lineas }].
// alGuardar(cobro): se llama después de guardar.
// Devuelve { elemento, enfocar, llenarTodo }.
export function crearFormularioCobro({ cliente, compras, alGuardar }) {
  const n = ++contador;
  const abiertos = compras
    .filter(c => c.pedido.estado !== "cerrado")
    .sort((a, b) => milisegundos(a.pedido.fecha) - milisegundos(b.pedido.fecha));
  const grupos = abiertos
    .map(c => ({ pedido: c.pedido, lineas: c.lineas.filter(l => pendienteLinea(l) > 0) }))
    .filter(g => g.lineas.length);
  const pendientes = grupos.flatMap(g => g.lineas.map(l => ({ pedidoId: g.pedido.id, linea: l })));
  const enCerrados = redondear(compras
    .filter(c => c.pedido.estado === "cerrado")
    .flatMap(c => c.lineas)
    .reduce((s, l) => s + pendienteLinea(l), 0));
  const saldo = leerSaldoFavor(cliente);
  const totalSaldo = redondear(saldo.transferencia + saldo.efectivo);
  const desmarcadas = new Set();

  const form = document.createElement("form");
  form.className = "form-cobro";
  form.noValidate = true;
  form.innerHTML = `
    <div class="pago-campos">
      <div class="campo">
        <label for="cobro-t-${n}">Transferencia</label>
        <input type="number" id="cobro-t-${n}" class="cobro-monto" step="0.01" min="0" inputmode="decimal" placeholder="0.00">
      </div>
      <div class="campo">
        <label for="cobro-e-${n}">Efectivo</label>
        <input type="number" id="cobro-e-${n}" class="cobro-monto" step="0.01" min="0" inputmode="decimal" placeholder="0.00">
      </div>
      <button type="button" class="boton-mini cobro-todo">Todo lo pendiente</button>
      <div class="cobro-total">
        <span class="etiqueta-campo">Total</span>
        <strong class="cobro-total-monto">$0.00</strong>
      </div>
    </div>
    ${totalSaldo > 0 ? `<label class="cobro-saldo"><input type="checkbox" class="cobro-usar-saldo" checked> Usar saldo a favor · <span class="num">${formatearMoneda(totalSaldo)}</span></label>` : ""}
    <div class="cobro-lista"></div>
    <div class="pago-pie">
      <div>
        <p class="pago-resumen"></p>
        <p class="pago-aviso"></p>
      </div>
      <button type="submit" class="boton">Registrar cobro</button>
    </div>
    <p class="ayuda error"></p>
  `;

  const inputT = form.querySelector(`#cobro-t-${n}`);
  const inputE = form.querySelector(`#cobro-e-${n}`);
  const usarSaldo = form.querySelector(".cobro-usar-saldo");
  const lista = form.querySelector(".cobro-lista");
  const totalMonto = form.querySelector(".cobro-total-monto");
  const resumen = form.querySelector(".pago-resumen");
  const aviso = form.querySelector(".pago-aviso");
  const error = form.querySelector(".error");
  const boton = form.querySelector('button[type="submit"]');

  const montos = () => ({
    transferencia: redondear(Math.max(0, Number(inputT.value) || 0)),
    efectivo: redondear(Math.max(0, Number(inputE.value) || 0))
  });
  const saldoUsado = () => (usarSaldo?.checked ? saldo : { transferencia: 0, efectivo: 0 });
  const marcadas = () => pendientes.filter(p => !desmarcadas.has(p.linea.id));
  const totalMarcado = () => redondear(marcadas().reduce((s, p) => s + pendienteLinea(p.linea), 0));

  function calcular() {
    const m = montos();
    const s = saldoUsado();
    const fondos = { transferencia: m.transferencia + s.transferencia, efectivo: m.efectivo + s.efectivo };
    return { m, ...repartirCobro(marcadas().map(p => ({ id: p.linea.id, pendiente: pendienteLinea(p.linea) })), fondos) };
  }

  function pintar() {
    const { m, aplicaciones, sobra } = calcular();
    const porId = new Map(aplicaciones.map(a => [a.id, a]));
    totalMonto.textContent = formatearMoneda(m.transferencia + m.efectivo);

    const tabla = document.createElement("table");
    tabla.className = "tabla-pedido tabla-pago";
    tabla.innerHTML = `<thead><tr><th class="col-check"></th><th>Producto</th><th class="num">Debe</th><th class="num">Se aplica</th><th>Queda</th></tr></thead>`;
    const cuerpo = document.createElement("tbody");

    for (const g of grupos) {
      const filaPedido = document.createElement("tr");
      filaPedido.className = "pago-pedido";
      const celda = crearCelda("", [`Pedido ${g.pedido.numero}`, formatearFechaCorta(g.pedido.fecha)].filter(Boolean).join(" · "));
      celda.colSpan = 5;
      filaPedido.appendChild(celda);
      cuerpo.appendChild(filaPedido);

      for (const l of g.lineas) {
        const marcada = !desmarcadas.has(l.id);
        const a = porId.get(l.id);
        const fila = document.createElement("tr");
        fila.className = `fila-pago${marcada ? " marcada" : ""}`;

        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = marcada;
        check.setAttribute("aria-label", `Incluir ${l.producto}`);
        check.addEventListener("change", () => {
          check.checked ? desmarcadas.delete(l.id) : desmarcadas.add(l.id);
          error.textContent = "";
          pintar();
        });

        // Cómo quedaría el producto con este cobro.
        const antes = pagosLinea(l);
        const despues = a
          ? { ...l, ...camposDePago(l, antes.transferencia + a.transferencia, antes.efectivo + a.efectivo) }
          : l;
        const info = etiquetaPago(despues);
        const etiqueta = document.createElement("span");
        etiqueta.className = `estado-pago ${info.clase}`;
        etiqueta.textContent = info.texto;
        if (info.detalle) etiqueta.title = info.detalle;

        const cantidad = Number(l.cantidad) || 1;
        fila.append(
          crearCelda("col-check", check),
          crearCelda("producto", cantidad > 1 ? `${l.producto} × ${cantidad}` : l.producto),
          crearCelda("num debe", formatearMoneda(pendienteLinea(l))),
          crearCelda("num aplica", a ? formatearMoneda(a.transferencia + a.efectivo) : "—"),
          crearCelda("estado", etiqueta)
        );
        fila.addEventListener("click", (e) => {
          if (e.target === check) return;
          check.checked = !check.checked;
          check.dispatchEvent(new Event("change"));
        });
        cuerpo.appendChild(fila);
      }
    }
    tabla.appendChild(cuerpo);
    lista.innerHTML = "";
    lista.appendChild(tabla);

    const aplicado = redondear(aplicaciones.reduce((s, a) => s + a.transferencia + a.efectivo, 0));
    resumen.textContent = aplicado
      ? `Se aplican ${formatearMoneda(aplicado)} a ${aplicaciones.length} ${aplicaciones.length === 1 ? "producto" : "productos"}`
      : "Escribe cuánto pagó";

    const avisos = [];
    const sobrante = redondear(sobra.transferencia + sobra.efectivo);
    const faltante = redondear(totalMarcado() - aplicado);
    if (sobrante > 0) avisos.push(`Sobran ${formatearMoneda(sobrante)}: quedan a favor de ${cliente.nombre}`);
    else if (aplicado > 0 && faltante > 0) avisos.push(`Abono: quedan pendientes ${formatearMoneda(faltante)}`);
    if (enCerrados > 0) avisos.push(`No incluye ${formatearMoneda(enCerrados)} pendientes en pedidos cerrados`);
    aviso.textContent = avisos.join(". ");
  }

  // Completa con efectivo lo que falte después de la transferencia y el saldo.
  function llenarTodo() {
    const s = saldoUsado();
    const falta = redondear(totalMarcado() - montos().transferencia - s.transferencia - s.efectivo);
    inputE.value = falta > 0 ? falta.toFixed(2) : "";
    error.textContent = "";
    pintar();
  }

  for (const input of [inputT, inputE]) {
    input.addEventListener("input", () => {
      error.textContent = "";
      pintar();
    });
  }
  usarSaldo?.addEventListener("change", pintar);
  form.querySelector(".cobro-todo").addEventListener("click", llenarTodo);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.textContent = "";
    const { m, aplicaciones } = calcular();
    if (m.transferencia + m.efectivo <= 0 && aplicaciones.length === 0) {
      error.textContent = "Escribe cuánto pagó por transferencia o en efectivo.";
      inputT.focus();
      return;
    }

    boton.disabled = true;
    boton.textContent = "Guardando…";
    try {
      const cobro = await registrarCobro({
        clienteId: cliente.id,
        clienteNombre: cliente.nombre,
        transferencia: m.transferencia,
        efectivo: m.efectivo,
        usarSaldo: !!usarSaldo?.checked,
        orden: marcadas().map(p => ({ pedidoId: p.pedidoId, lineaId: p.linea.id }))
      });
      await alGuardar?.(cobro);
    } catch (err) {
      console.error("Error registrando el cobro:", err);
      error.textContent = /cerrado/.test(err.message) ? `${err.message}. Recarga la página.` : AVISO_CONEXION;
    } finally {
      boton.disabled = false;
      boton.textContent = "Registrar cobro";
    }
  });

  pintar();
  return {
    elemento: form,
    hayPendientes: pendientes.length > 0,
    enfocar: () => inputT.focus({ preventScroll: true }),
    llenarTodo
  };
}

// Texto para avisar que se guardó: "Cobro #12 registrado · $26.00".
export function textoCobroRegistrado(cobro) {
  return `✓ Cobro #${String(cobro.numero).padStart(4, "0")} registrado · ${formatearMoneda(cobro.total)}`;
}
