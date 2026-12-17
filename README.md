# Control de Ventas Temu

App web para llevar el registro de pedidos, clientes y el fondo del negocio
familiar de reventa por Temu. Sin backend propio: es un sitio estático
(HTML/CSS/JS) que se conecta directo a Firestore y Firebase Authentication
desde el navegador. Se publica en GitHub Pages.

## Qué hace hoy

### Pedidos (`pedidos.html`)
- **Tabla de pedidos** con columnas **Pedido · Fecha · Clientes · Unid. ·
  Vendido · Por cobrar · Ganancia · Estado** y un pie con los totales. Toda
  la fila abre el pedido. Sale del resumen guardado en cada pedido, sin
  leer sus líneas. El número del pedido nuevo se propone solo.
- **Registrar productos**, con dos modos:
  - **Por cliente:** se elige el cliente una sola vez en una **lista
    propia del sitio** (del ancho del campo): filtra mientras escribes,
    sin importar acentos ni mayúsculas, resalta lo que coincide y muestra
    el teléfono o **cuánto debe**. Si el nombre no existe, la última
    opción es **"+ Crear cliente"** (se crea al guardar). ↑ ↓ para
    moverse, Enter elige y pasa al primer producto, Esc cierra. Debajo van
    varias filas de **producto · cantidad · precio
    unitario**. El total de cada fila se calcula solo. Con Enter se pasa
    de producto → cantidad → precio → fila nueva; **Ctrl + Enter** guarda
    todo de una vez. También sirve para **compras personales** (lo que se
    compra para uno mismo en el mismo pedido).
  - **Pegar lista:** una línea por producto con el formato
    `Cliente, Producto, Cantidad, Precio unitario` (la cantidad es
    opcional; si falta, vale 1). Acepta comas, punto y coma o columnas
    copiadas de Excel. Muestra un resumen antes de guardar y avisa qué
    línea tiene un error.
- **Tabla del pedido** con columnas **Cliente · Producto · Cant. ·
  P. unitario · Total · Estado · Editar · Eliminar**. Las filas van
  agrupadas por cliente, con un **subtotal** (unidades, total y cuánto
  debe) y, al final, el **total del pedido** y lo que falta por cobrar.
- **Estado de pago** de cada producto, calculado a partir de los cobros:
  **Pendiente** (ámbar), **Parcial** (borde ámbar; el detalle sale al pasar
  el cursor), **Efectivo** (verde), **Transferencia** (azul) o **Pagado**
  (mitad azul y mitad verde: pagado con las dos formas). Ya no cambia al
  tocarlo. Si un cliente debe, su subtotal muestra **Cobrar**, que abre el
  formulario de cobro solo con lo suyo en este pedido. El total del pedido
  dice cuánto entró en efectivo y cuánto por transferencia.
- Un producto con pagos de un cobro no se puede eliminar ni bajar de
  precio por debajo de lo pagado: primero se anula el cobro.
- **Pedidos largos:** desde 4 clientes aparece una barra sobre la tabla:
  - **Buscador** por cliente o producto (sin importar acentos). Buscar el
    nombre de un cliente muestra todo lo suyo.
  - **Solo pendientes:** deja lo que falta cobrar.
  - **Grupos plegables:** la flecha junto al cliente oculta sus productos y
    deja una fila con productos, unidades, total y cuánto debe (con
    "Cobrar"); tocarla lo despliega. **Plegar todo / Desplegar todo**.
  - Al buscar o filtrar, los grupos se abren y el pie dice cuántos
    productos se muestran. Lo plegado se mantiene al marcar pagos o editar.
- **Editar** dentro de la misma fila (producto, cantidad y precio, con el
  total recalculándose). Enter guarda, Esc cancela.
- **Cerrar pedido:** se ingresa lo gastado en Temu y, mientras escribes,
  aparece el **cuadre**: cobrado en efectivo y por transferencia, compras
  personales (no se recuperan), ganancia y **distribución** (reembolso y lo que va al Fondo).
  Lo gastado se recupera primero con lo que ya llegó por transferencia y
  el resto con el efectivo; lo que sobra del efectivo es lo que va al
  Fondo. Si quedan pagos pendientes, avisa antes de cerrar. El cierre y la
  ganancia del Fondo se guardan en una sola operación, y el botón se
  bloquea mientras procesa. Un pedido cerrado ya no se edita y muestra su
  cuadre.
- **Reabrir pedido:** si un cierre quedó mal (por ejemplo, un monto mal
  escrito), el botón **Reabrir pedido** quita su ganancia del Fondo y lo
  deja abierto otra vez, en una sola operación. Se corrige y se vuelve a
  cerrar.
- En **celular** la tabla se convierte en tarjetas: nombre del cliente
  arriba, sus productos (con el detalle `2 × $6.00`) y el subtotal abajo.

### Clientes (`clientes.html`) y ficha del cliente (`cliente.html`)
- **Tabla de clientes** con columnas **Cliente · Teléfono · Pedidos ·
  Total comprado · Debe · Editar · Eliminar**. Lo que se debe sale en
  ámbar; si no debe nada, "Al día" en verde. Al final, un pie con el
  número de clientes, cuántos tienen saldo pendiente, el total comprado
  y el total por cobrar.
- **Buscador** por nombre (sin importar acentos ni mayúsculas) o teléfono,
  y **orden** por nombre, más deuda o más comprado.
- **Alta, edición y eliminación al instante:** editar es dentro de la
  misma fila (Enter guarda, Esc cancela); no deja guardar un nombre vacío
  ni repetido; al eliminar avisa si el cliente aún debe. Si falla la
  conexión, el cambio se deshace y aparece un aviso.
- En **celular** cada cliente es una tarjeta: nombre y deuda arriba;
  teléfono, pedidos y total comprado abajo, con los botones a la derecha.
- Ficha de cada cliente (clic en su nombre): total comprado, **pagado** y
  pendiente; y una **tabla por pedido** (con su estado, fecha y enlace al
  pedido): Producto · Cant. · Precio · Total · **Pago** (Efectivo,
  Transferencia, Pagado, Parcial o Pendiente). En el pie, el subtotal y cuánto se pagó de
  cada forma. En celular cada producto es una tarjeta.
- **Registrar cobro** (en la ficha, si el cliente debe, y en el cuadro
  **Cobrar** del pedido): se escribe cuánto llegó **por transferencia** y
  cuánto **en efectivo**; los dos pueden ir juntos. El dinero se reparte
  solo **del pedido más antiguo al más nuevo**, primero la transferencia y
  después el efectivo. Si no alcanza, el último producto queda **Parcial**
  (abono); si sobra, queda como **saldo a favor** del cliente, que se puede
  usar en el siguiente cobro. Se pueden quitar productos de la lista. Solo
  entran pedidos **abiertos** (avisa si hay saldo en pedidos cerrados). No
  toca el Fondo: la ganancia entra al cerrar cada pedido, con los montos
  exactos de cada forma.
- **Cobros** en la ficha: cada cobro con su número de recibo (#0001), fecha,
  pedidos, forma y monto, y los pagos marcados sin cobro (los de antes, o
  marcados al registrar el producto) agrupados por pedido y forma. Los dos
  se pueden **anular**: los productos vuelven a como estaban. Un cobro
  anulado no se borra, queda tachado. No se puede anular en un pedido
  cerrado (hay que reabrirlo) ni un cobro cuyo saldo a favor ya se usó.
- Atajo **Cobrar** junto a lo que debe cada cliente en Resumen (Por cobrar)
  y en Clientes: abre su ficha con el cobro listo por todo lo pendiente.
- **Recibo en PDF** por pedido (librería jsPDF por CDN): producto,
  cantidad, **pago**, precio unitario y total; debajo, lo pagado en
  efectivo y por transferencia, y el saldo (**Pagado** o **Pendiente**).
  Los nombres largos siguen en la línea de abajo.
- **Recibo PDF de cada cobro** (botón PDF en el historial): número de
  recibo, cliente, fecha, cada producto con lo que se pagó por
  transferencia y en efectivo, saldo a favor usado o que queda, y total
  recibido. Si el cobro está anulado, lo dice.

### Cobros (`cobros.html`)
- Todos los recibos, del más nuevo al más antiguo: Recibo · Fecha ·
  Cliente (enlace a su ficha) · Aplicado a · Forma · Monto, con **PDF** y
  **Anular**.
- Arriba, lo **cobrado**, cuánto **por transferencia** y cuánto **en
  efectivo** según los filtros: sirve para cuadrar el día o revisar el
  banco.
- Filtros: buscar por cliente o número de recibo, periodo (**Hoy**,
  **Últimos 7 días**, **Este mes**, **Todo**) y forma de pago. Los
  anulados se ven tachados y no suman.
- Los pagos marcados sin cobro no aparecen aquí (no tienen recibo ni
  fecha): se ven en la ficha de cada cliente.

### Resumen (`index.html`) y Fondo (`fondo.html`)
- Resumen: saldo del fondo (con cuánto hay en efectivo y en la cuenta del
  banco), ganancia acumulada, pedidos abiertos, pagos pendientes y
  últimos movimientos. Dos tablas:
  - **Pedidos abiertos:** Pedido · Fecha · Clientes · Unid. · Vendido ·
    Por cobrar, con totales.
  - **Por cobrar:** quién debe y cuánto, sumando todos los pedidos, de
    mayor a menor deuda. Toda la fila abre la ficha del cliente.
- Fondo: saldo total separado en **En efectivo** y **Banco**, y una
  **tabla de movimientos**: Fecha · Tipo · Cuenta · Nota · Monto.
  - **Filtros** por cuenta (un traspaso aparece en las dos) y por tipo
    (ganancia, gasto, retiro, aporte, **traspaso**).
  - Pie con lo que **entró**, lo que **salió** y el **neto** de lo
    filtrado; con una cuenta elegida, el neto es su saldo.
  - Edición en la misma fila (Enter guarda, Esc cancela) y eliminación.
    La ganancia es **automática** (se corrige reabriendo el pedido) y su
    nota abre el pedido.
  - En celular cada movimiento es una tarjeta.
  - Al cerrar un pedido, su ganancia entra sola al lugar correcto: lo que
    llegó por transferencia de más queda en la cuenta; el resto, en
    efectivo. La nota dice de qué pedido viene.
  - **Traspaso:** para cuando depositas efectivo en el banco o sacas del
    cajero. No cambia el total, solo dónde está.
  - Las ganancias son automáticas: no se editan ni se borran sueltas; se
    corrigen reabriendo el pedido.

### Acceso
- Login con correo y contraseña (`login.html`). Todas las páginas están
  protegidas: sin sesión, redirigen solas al login.

## Cómo se guardan los datos (Firestore)

```
clientes/{id}                 nombre, telefono
pedidos/{id}                  numero, fecha, estado, totales del cierre, resumen
pedidos/{id}/detalle/{id}     una línea (producto) del pedido
movimientosFondo/{id}         tipo, monto, cuenta, nota, pedidoId, fecha
cobros/{id}                   numero, clienteId, clienteNombre, fecha, transferencia,
                              efectivo, total, saldoAntes, saldoDespues, aplicaciones,
                              anulado
contadores/cobros             ultimo (último número de recibo)
```

**Línea de un pedido** (`pedidos/{id}/detalle`):

| Campo | Venta a cliente | Compra personal |
|---|---|---|
| `producto`, `cantidad` | ✓ | ✓ |
| `precioUnitario` / `precioCobrado` (total) | ✓ | — |
| `costoUnitario` / `costoTemuPersonal` (total) | — | ✓ |
| `clienteId`, `clienteNombre`, `pagado` | ✓ | — |
| `metodoPago` (`"efectivo"` / `"transferencia"` / `"mixto"`, `null` si falta pagar) | ✓ | — |
| `pagoTransferencia`, `pagoEfectivo` (solo si recibió un cobro) | ✓ | — |

- Se guardan **el precio unitario y el total** de cada línea. Los totales,
  la ganancia del cierre y el recibo usan el total, así que todo sigue
  funcionando igual que antes de agregar la cantidad.
- Las líneas registradas antes de existir la cantidad no la tienen: el
  sitio las trata como **cantidad 1**.
- Las líneas pagadas antes de existir la forma de pago no tienen
  `metodoPago`: se toman como **efectivo**.
- Las líneas pagadas antes de existir los cobros **no se modifican**: no
  tienen `pagoTransferencia` ni `pagoEfectivo`, y valen completas en su
  `metodoPago`. Solo las que reciben un cobro guardan los montos.
- El cliente guarda `saldoFavor: { transferencia, efectivo }` cuando un
  cobro deja dinero de más.
- Al cerrar, el pedido guarda también su `cuadre` (efectivo,
  transferencia, pendiente, cuánto se recupera de cada uno y dónde quedó
  la ganancia). Los pedidos cerrados antes de este cambio no lo tienen y
  solo muestran total, gasto y ganancia.
- Cada movimiento del Fondo guarda `cuenta`: `"efectivo"` o `"banco"`
  (en un traspaso, a dónde llegó el dinero). Los movimientos de antes no
  la tienen y se cuentan como **efectivo**; si alguno era del banco, se
  edita (o, si es una ganancia, se registra un traspaso).

**Resumen de cada pedido** (`pedidos/{id}.resumen`): productos, unidades,
total cobrado, por cobrar, pagos pendientes, costo personal y, por
cliente, sus unidades, total y pendiente.

- Se actualiza en **la misma operación** que cada cambio de línea
  (agregar, editar, eliminar, marcar pago, cerrar), así que nunca queda
  distinto de las líneas.
- Resumen, Clientes y la ficha del cliente leen este resumen en lugar de
  abrir cada pedido. Con 30 pedidos de 80 productos, una pantalla pasó de
  ~2,400 lecturas a ~30–150.
- Los pedidos creados antes de este cambio se ponen al día solos la
  primera vez que se abre Resumen o Clientes. Si un resumen no coincide
  con sus líneas (por ejemplo, tras editar algo a mano en la consola de
  Firebase), se corrige al abrir ese pedido.

## Diseño

- Tema oscuro con la paleta azul:
  `#0466c8 · #0353a4 · #023e7d · #002855 · #001845 · #001233 · #33415c ·
  #5c677d · #7d8597 · #979dac`.
- Colores de estado: **ámbar** pendiente, **verde** pagado, **terracota**
  para lo que sale (gastos, compras personales, eliminar).
- **Identidad visual:** logo (bolsa con check + "Control de Ventas"),
  favicon e íconos de línea en `img/`. Los íconos salen de un solo archivo,
  `img/iconos.svg`, con la función `icono()` de `js/iconos.js`. Van en el
  menú, en los botones principales y en las acciones de la tabla; dónde
  usar cada uno está en `GUIA-LOGO-E-ICONOS.md`.
- **Textos cortos:** etiquetas y opciones sin explicaciones entre paréntesis. La ayuda que sí sirve (atajos de teclado, formato de Pegar lista) va en un ícono ⓘ que se abre al tocarlo.
- Botones de acción rellenos: **azul** editar, **rojo** eliminar, **verde**
  guardar, **gris** cancelar (solo ícono, con `title` y `aria-label`).
- Todos los colores están definidos una sola vez en `:root` de
  `css/styles.css`; las reglas para celular solo cambian la distribución,
  nunca los colores. Si se ven distintos entre aparatos, es por la
  pantalla (modo de color, brillo), no por el sitio.
- Tipografías (Google Fonts): **Bricolage Grotesque** (títulos y nombres),
  **Figtree** (texto) y **DM Mono** (cifras, para que los montos queden
  alineados). Se cambian en un solo lugar: las variables `--font-*` de
  `:root` y el enlace de Google Fonts en el `<head>` de cada página.

## Plan de mejoras

### Tablas en todo el sitio
| Etapa | Qué | Estado |
|---|---|---|
| 1 | Pedido: cantidad + precio unitario, tabla con columnas de edición | ✅ Hecha |
| 2 | Resumen guardado en cada pedido (carga rápida) | ✅ Hecha |
| 3 | Tabla de Clientes: teléfono, pedidos, total comprado, debe, editar, eliminar | ✅ Hecha |
| 4 | Tabla de la lista de Pedidos (fecha, clientes, unidades, vendido, por cobrar, ganancia) y tablas en Resumen | ✅ Hecha |
| 5 | Tabla de movimientos en Fondo y compras en tabla en la ficha del cliente | ✅ Hecha |

### Otras mejoras ya hechas
- ✅ Captura rápida por cliente y pegar lista.
- ✅ Cambios al instante (pago, editar, eliminar, agregar) sin recargar
  todo el pedido; solo se descarga el pedido abierto.
- ✅ Validaciones con mensajes en español y avisos cuando falla la conexión.
- ✅ Nombres y productos se muestran como texto (un `<` en un nombre ya no
  rompe la pantalla) en la tabla del pedido y la ficha del cliente.

- ✅ Forma de pago (efectivo / transferencia) y cuadre de efectivo al
  cerrar; cierre y ganancia en una sola operación.
- ✅ Reabrir un pedido cerrado (quita su ganancia del Fondo) y Fondo
  separado en efectivo y cuenta del banco, con traspasos.

- ✅ Un pago que cubre varios pedidos (Registrar pago en la ficha del
  cliente) y herramientas para pedidos largos.
- ✅ Cobros con pago dividido (transferencia + efectivo), abonos, saldo a
  favor, historial con número de recibo y anular.

- ✅ Página Cobros en el menú (totales por forma, filtros por fecha) y
  recibo PDF de cada cobro.

### Pendientes
- **Ver los cambios sin Ctrl + F5:** número de versión en los archivos del
  sitio para que el navegador no use la copia guardada.
- **Mantenimiento:** una sola función compartida para formatear dinero,
  guardar montos en centavos y modo sin conexión de Firebase.

## Activar el login (una vez, en la consola de Firebase)

1. **Firebase Console → Authentication → Comenzar** (si es la primera vez
   que se usa Authentication en este proyecto).
2. Pestaña **Sign-in method** → habilita el proveedor **Correo
   electrónico/contraseña**.
3. Pestaña **Users** → **Add user** → crea una cuenta para cada persona
   que vaya a usar la app. No hay pantalla de registro público a
   propósito: las cuentas solo se crean desde la consola.
4. Prueba entrar en `login.html` con ese correo y contraseña.

## Reglas de seguridad de Firestore

En **Firestore Database → Reglas**, usa estas reglas, que solo permiten
leer o escribir con una sesión iniciada:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

Dale clic a **Publicar**. Aunque alguien encuentre el link de la app o el
`firebaseConfig` (que siempre es público), no puede leer ni modificar nada
sin iniciar sesión. Estas reglas ya permiten guardar el resumen de cada
pedido; si algún día las restringes por campo, deja permitido actualizar
`resumen` en `pedidos/{id}`.

## Publicar en GitHub Pages

1. Sube esta carpeta a un repositorio en GitHub (rama `main`).
2. En el repositorio: **Settings → Pages → Source** → rama `main`, carpeta
   `/ (root)`.
3. GitHub da un enlace tipo `https://tuusuario.github.io/nombre-repo/`.

Para subir cambios:

```bash
git add .
git commit -m "Pantalla: qué cambió"
git push
```

## Estructura del proyecto

```
control-ventas-temu/
├── login.html            Iniciar sesión
├── index.html            Resumen (saldo, pendientes, movimientos)
├── pedidos.html          Lista de pedidos y detalle de un pedido
├── clientes.html         Clientes
├── cliente.html          Ficha de un cliente + recibo PDF
├── cobros.html           Todos los cobros con sus recibos
├── fondo.html            Fondo
├── GUIA-LOGO-E-ICONOS.md Cómo usar el logo, el favicon y los íconos
├── img/                  Logo, favicon, ícono de app e iconos.svg (sprite de íconos)
├── css/
│   └── styles.css        Colores, tipografía, tablas, tarjetas en celular
└── js/
    ├── firebase-config.js   Conexión a Firebase (Firestore + Auth)
    ├── auth-guard.js        Protege las páginas y maneja "Cerrar sesión"
    ├── iconos.js            icono(nombre): inserta un ícono del sprite
    ├── comun.js             Avisos, celdas de tabla y comparar nombres (compartido)
    ├── login.js             Lógica de login.html
    ├── db.js                Lectura/escritura en Firestore y resumen de pedidos
    ├── cuadre.js            Pagos por producto, reparto de cobros y cuadre del cierre
    ├── movimientos.js       Fondo: efectivo/cuenta, saldos y filas de movimientos
    ├── tablas-pedidos.js    Tablas de pedidos y de quién debe (Pedidos y Resumen)
    ├── selector-cliente.js  Lista para elegir o crear cliente al registrar productos
    ├── formulario-cobro.js  Registrar cobro: transferencia + efectivo (ficha y pedido)
    ├── recibo-cobro.js      Textos de un cobro y su recibo PDF
    ├── cobros.js            Lógica de la página Cobros
    ├── dashboard.js         Lógica del Resumen
    ├── pedidos.js           Captura, tabla, edición y cierre de pedidos
    ├── clientes.js          Tabla de clientes: buscar, ordenar, editar, eliminar
    ├── cliente.js           Ficha del cliente + recibo PDF
    └── fondo.js             Lógica de Fondo
```
