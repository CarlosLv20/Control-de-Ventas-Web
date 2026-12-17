// Lista propia para elegir o crear un cliente mientras se escribe.
// Reemplaza al <datalist> del navegador, que no se puede adaptar al estilo
// del sitio. Todo se arma como texto, así un "<" en un nombre no rompe nada.
//
// input: el campo de texto, dentro de un .selector-cliente que también tiene
//   un .selector-flecha (botón) y un .selector-lista (<ul>).
// obtenerClientes(): [{ id, nombre, telefono, debe }] al momento de abrir.
// alCambiar(): se llama cuando se elige una opción.
import { normalizarNombre } from "./comun.js";

function formatearMoneda(valor) {
  return "$" + (Number(valor) || 0).toFixed(2);
}

// Texto normalizado letra por letra, con la posición de cada letra en el
// original, para resaltar lo que coincide aunque lleve acentos.
function normalizarConPosiciones(texto) {
  let normal = "";
  const posiciones = [];
  for (let i = 0; i < texto.length; i++) {
    const letra = texto[i].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    for (const l of letra) {
      normal += l;
      posiciones.push(i);
    }
  }
  return { normal, posiciones };
}

function crearNombreResaltado(nombre, busqueda) {
  const span = document.createElement("span");
  span.className = "selector-nombre";
  const clave = normalizarNombre(busqueda);
  const { normal, posiciones } = normalizarConPosiciones(nombre);
  const inicio = clave ? normal.indexOf(clave) : -1;
  if (inicio < 0) {
    span.textContent = nombre;
    return span;
  }
  const desde = posiciones[inicio];
  const hasta = posiciones[inicio + clave.length - 1] + 1;
  const marca = document.createElement("mark");
  marca.textContent = nombre.slice(desde, hasta);
  span.append(nombre.slice(0, desde), marca, nombre.slice(hasta));
  return span;
}

// Primero los que empiezan con lo escrito, luego los que lo contienen; A–Z.
function filtrar(clientes, busqueda) {
  const clave = normalizarNombre(busqueda);
  const conClave = clientes.map(c => ({ c, n: normalizarNombre(c.nombre || "") }));
  const encontrados = clave ? conClave.filter(x => x.n.includes(clave)) : conClave;
  return encontrados
    .sort((a, b) => (clave ? (b.n.startsWith(clave) - a.n.startsWith(clave)) : 0) || a.n.localeCompare(b.n))
    .map(x => x.c);
}

export function crearSelectorCliente({ input, obtenerClientes, alCambiar = () => {} }) {
  const contenedor = input.closest(".selector-cliente");
  const lista = contenedor.querySelector(".selector-lista");
  const flecha = contenedor.querySelector(".selector-flecha");

  let opciones = [];   // [{ nombre, crear }]
  let activa = -1;
  let abierta = false;

  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", lista.id);
  input.autocomplete = "off";

  function pintar() {
    const busqueda = input.value.trim();
    const clave = normalizarNombre(busqueda);
    const clientes = filtrar(obtenerClientes(), busqueda);
    const existe = clientes.some(c => normalizarNombre(c.nombre || "") === clave);

    opciones = clientes.map(c => ({ nombre: c.nombre, crear: false }));
    if (clave && !existe) opciones.push({ nombre: busqueda.replace(/\s+/g, " "), crear: true });
    if (activa >= opciones.length) activa = opciones.length - 1;

    lista.innerHTML = "";
    if (opciones.length === 0) {
      const vacio = document.createElement("li");
      vacio.className = "selector-vacio";
      vacio.textContent = "Sin clientes";
      lista.appendChild(vacio);
    }

    opciones.forEach((op, i) => {
      const li = document.createElement("li");
      li.id = `${lista.id}-${i}`;
      li.setAttribute("role", "option");
      li.dataset.indice = i;
      if (op.crear) {
        li.className = "selector-crear";
        li.textContent = `+ Crear cliente "${op.nombre}"`;
      } else {
        const c = clientes[i];
        li.appendChild(crearNombreResaltado(c.nombre || "", busqueda));
        const dato = document.createElement("span");
        if (c.debe > 0) {
          dato.className = "selector-debe";
          dato.textContent = `debe ${formatearMoneda(c.debe)}`;
        } else {
          dato.className = "selector-telefono";
          dato.textContent = c.telefono || "";
        }
        li.appendChild(dato);
      }
      if (i === activa) {
        li.classList.add("activa");
        li.setAttribute("aria-selected", "true");
      }
      lista.appendChild(li);
    });

    if (activa >= 0) {
      input.setAttribute("aria-activedescendant", `${lista.id}-${activa}`);
      lista.children[activa]?.scrollIntoView({ block: "nearest" });
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function abrir() {
    abierta = true;
    contenedor.classList.add("abierta");
    input.setAttribute("aria-expanded", "true");
    pintar();
  }

  function cerrar() {
    abierta = false;
    activa = -1;
    contenedor.classList.remove("abierta");
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function elegir(i) {
    const op = opciones[i];
    if (!op) return;
    input.value = op.nombre;
    cerrar();
    alCambiar();
  }

  input.addEventListener("input", () => {
    activa = input.value.trim() ? 0 : -1;
    abrir();
  });
  input.addEventListener("click", () => { if (!abierta) abrir(); });
  input.addEventListener("blur", cerrar);

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!abierta) abrir();
      activa = Math.min(activa + 1, opciones.length - 1);
      pintar();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activa = Math.max(activa - 1, 0);
      pintar();
    } else if (e.key === "Escape" && abierta) {
      e.preventDefault();
      cerrar();
    } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && abierta && activa >= 0) {
      // Elige la opción; el formulario sigue con su Enter (pasar al producto).
      elegir(activa);
    } else if (e.key === "Tab" && abierta) {
      cerrar();
    }
  });

  // mousedown en lugar de click: así el campo no pierde el foco antes de elegir.
  lista.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const li = e.target.closest("li[data-indice]");
    if (li) elegir(Number(li.dataset.indice));
  });
  lista.addEventListener("mousemove", (e) => {
    const li = e.target.closest("li[data-indice]");
    if (li && Number(li.dataset.indice) !== activa) {
      activa = Number(li.dataset.indice);
      pintar();
    }
  });

  flecha.addEventListener("mousedown", (e) => {
    e.preventDefault();
    if (abierta) {
      cerrar();
    } else {
      input.focus();
      abrir();
    }
  });

  return { cerrar };
}
