# Manual de usuario — Canchas Control

**Versión 1.3 · Diciembre 2026**

Este manual tiene dos partes:

- **[Parte A — Clientes](#parte-a--clientes):** cómo reservar una cancha desde el celular.
- **[Parte B — Coordinadores y operadores](#parte-b--coordinadores-y-operadores):** el trabajo diario en la sede: confirmar reservas, agenda, ventas e inventario.

Las tareas del administrador (sedes, usuarios, productos, reportes, configuración) están en el [Manual del administrador](MANUAL-ADMINISTRADOR.md).

> Las capturas son de una instalación de demostración: nombres, precios y sedes son de ejemplo.

---

## Parte A — Clientes

### A.1 La página de inicio

Abre la dirección de la cancha en el celular (te la comparten por WhatsApp, Instagram o Google Maps). Verás la portada, las sedes con dirección, horario y precios, las fotos y los servicios.

| Inicio | Sedes y precios |
|---|---|
| <img src="img/cliente-01-inicio.jpg" width="260"> | <img src="img/cliente-02-sedes.jpg" width="260"> |

- **Reservar cancha** (abajo, siempre visible) o **Reservar en esta sede** te llevan a reservar.
- El botón verde 💬 abre un chat de WhatsApp con la cancha.
- Tocar una dirección la abre en Google Maps.

> **Consejo:** en el navegador del celular elige *"Agregar a pantalla de inicio"* y la página queda con su ícono, como una app.

### A.2 Hacer una reserva

| 1. Sede y cancha | 2. Fecha, duración y hora | 3. Tus datos |
|---|---|---|
| <img src="img/cliente-03-cancha.jpg" width="230"> | <img src="img/cliente-04-horarios.jpg" width="230"> | <img src="img/cliente-05-datos.jpg" width="230"> |

1. **Elige la sede** y, si quieres, filtra por **Fútbol 5** o **Fútbol 8**. Toca la **cancha** (ves el precio por hora o "desde", y sus fotos).
2. **Elige la fecha** (hasta 60 días adelante) y la **duración** (1 a 3 horas).
3. **Toca una hora libre.** Las tachadas ya están ocupadas o ya pasaron. Si el precio cambia según la hora (ej. más caro en la noche o el fin de semana), lo ves debajo de cada hora. La página baja sola a tus datos.
4. Revisa el **resumen** (sede, cancha, día, hora y **total**, calculado con el precio de cada franja).

<img src="img/cliente-08-precios-franja.jpg" width="240">
5. Escribe tu **nombre** y tu **celular**. El email es opcional.
6. Marca la casilla de **autorización de datos** (es obligatoria; puedes leer la política en el enlace).
7. Toca **Reservar**.

### A.3 Después de reservar

<img src="img/cliente-06-exito.jpg" width="260" align="right">

- Verás tu **código de reserva** (6 letras y números). **Guárdalo**: tómale captura de pantalla.
- La reserva queda **Pendiente**. El **coordinador de la sede te escribirá por WhatsApp o te llamará** al número que dejaste para confirmarla.
- Cuando te confirme, tu horario está asegurado.

Si no te contactan, llama a la sede (el teléfono está en la página de inicio).

<br clear="right">

### A.4 Consultar o cancelar tu reserva

<img src="img/cliente-07-mi-reserva.jpg" width="260" align="right">

1. En la página de reservas toca **Mi reserva** (arriba a la derecha).
2. Escribe tu **código** y tu **celular**, y toca **Buscar**.
3. Ves el estado. Para cancelar, toca **Cancelar reserva**.

**Reglas:**
- Puedes cancelar en línea hasta **2 horas antes** del partido. Después, llama a la sede.
- Puedes tener **máximo 3 reservas pendientes** de confirmar con el mismo celular.

<br clear="right">

### A.5 Estados de una reserva

| Estado | Qué significa |
|---|---|
| **Pendiente** | La recibimos; el coordinador te contactará para confirmarla. |
| **Confirmada** | Tu horario está asegurado. |
| **Completada** | Ya jugaste. ¡Gracias! |
| **Cancelada** | La cancelaste tú o la sede. |
| **No asistió** | No se presentó nadie a la hora reservada. |

---

## Parte B — Coordinadores y operadores

### B.1 Primeros pasos

**Ingresar**

<img src="img/operador-01-login.jpg" width="240" align="right">

1. Abre `https://tu-dominio/app` en el celular.
2. Escribe el email y la contraseña que te dio el administrador y toca **Ingresar**.
3. **Instala el panel en tu celular:**
   - **Android (Chrome):** menú ⋮ → *Agregar a pantalla de inicio* (o *Instalar app*).
   - **iPhone (Safari):** botón Compartir → *Agregar a inicio*.

**La primera vez**, cambia tu contraseña en **Más → Cambiar contraseña**.

**Qué ves según tu rol**
- **Operador / coordinador:** solo tu sede. Pestañas: Inicio, Reservas, Ventas, Inventario y Más.
- **Administrador:** todas las sedes, más productos, usuarios y reportes (ver el manual del administrador).

<br clear="right">

**La barra de abajo**

| Pestaña | Para qué |
|---|---|
| 🏠 **Inicio** | Reservas por confirmar y resumen del día |
| 📅 **Reservas** | Agenda de canchas por día |
| 🛒 **Ventas** | Vender productos (descuenta inventario solo) |
| 📦 **Inventario** | Stock, entradas, salidas y conteos |
| ☰ **Más** | Cambiar contraseña y salir |

### B.2 Confirmar reservas web (tarea principal del coordinador)

Cada vez que un cliente reserva en la web **te llega un WhatsApp** con sede, cliente, celular, cancha, fecha, hora, valor, código y un **enlace**.

| Lista "Por confirmar" (Inicio) | Detalle de la reserva |
|---|---|
| <img src="img/operador-02-por-confirmar.jpg" width="260"> | <img src="img/operador-06-detalle.jpg" width="260"> |

**Paso a paso:**
1. Toca el **enlace del WhatsApp**: se abre esa reserva en el panel. También puedes ir a **Inicio → Por confirmar**, donde están todas las pendientes de tu sede.
2. Contacta al cliente:
   - **💬 WhatsApp:** abre el chat con el cliente con un **mensaje de confirmación ya escrito** (sede, cancha, fecha, hora, valor y código). Solo toca enviar.
   - **📞 Llamar:** si prefieres hablar.
3. Cuando el cliente responda, toca **✅ Confirmar**. La reserva sale de la lista.
4. Si no responde o no quiere la reserva, ábrela con **Ver** y toca **Cancelar** para liberar la cancha.

> **Importante:** no confirmes sin haber contactado al cliente. Así evitas reservas falsas o hechas con el número de otra persona.

### B.3 La agenda de reservas

| Agenda del día | Reservas en la agenda |
|---|---|
| <img src="img/operador-04-agenda.jpg" width="260"> | <img src="img/operador-05-agenda-reservas.jpg" width="260"> |

- Cambia de día con **◀ ▶**, el calendario o **Hoy**.
- En el celular ves **una cancha a la vez**: cámbiala con los botones de arriba (Cancha 1 · F5, Cancha 2 · F5…). En computador se ven todas.
- Cada bloque de color es una reserva: amarillo = pendiente, azul = confirmada, verde = completada. 💵 = pagada.
- Las horas **rayadas en gris** están fuera del horario de atención de ese tipo de cancha ese día (no se pueden reservar).
- Al pasar el dedo o el mouse por un espacio libre ves el precio por hora de esa franja.
- Debajo está el **listado del día** con hora, cancha, cliente, estado, precio, pago y código.

**Gestionar una reserva:** tócala para abrir el detalle (imagen de B.2). Desde ahí puedes:

| Botón | Cuándo usarlo |
|---|---|
| **Confirmar** | El cliente confirmó. |
| **💬 Enviar confirmación por WhatsApp** | Para escribirle con el mensaje listo. |
| **💵 Cobrar** | Al recibir el pago de la cancha: eliges el método (efectivo, tarjeta, transferencia/Nequi/Daviplata u otro). Cuenta en la caja del día. |
| **Anular cobro** | Si se marcó pagada por error (sale de la caja). |
| **Marcar jugada** | Al terminar el partido. |
| **No asistió** | No llegó nadie. |
| **Cancelar** | Se cae la reserva (libera la cancha). |
| **Reactivar** | Para deshacer una cancelación (si el horario sigue libre). |
| **Historial de cambios** | Muestra quién hizo qué y cuándo. |

### B.4 Crear una reserva por teléfono o en mostrador

<img src="img/operador-07-nueva-reserva.jpg" width="250" align="right">

1. En **Reservas**, toca **+ Nueva reserva**, o toca un **espacio vacío** de la agenda (se llenan solos la cancha y la hora).
2. Completa cancha, fecha, hora, duración, **nombre** y **celular** del cliente.
3. Elige el origen (**Mostrador** o **Teléfono / WhatsApp**). Si ya pagó, marca **Ya pagó** y elige el **método de pago**.
   El precio se calcula solo según la tarifa de la franja horaria.
4. Toca **Reservar**. Queda **confirmada** de una vez.

Si el horario se cruza con otra reserva, el sistema no te deja guardarla y te avisa.

<br clear="right">

### B.5 Vender productos

| Elegir productos | Cobrar |
|---|---|
| <img src="img/operador-08-ventas.jpg" width="260"> | <img src="img/operador-09-cobrar.jpg" width="260"> |

1. En **Ventas**, toca cada producto para agregarlo (un toque = una unidad). Puedes buscar por nombre.
2. Abajo aparece la barra con la cantidad y el total. Toca **Ver y cobrar**.
3. Ajusta las cantidades si hace falta (0 lo quita), elige el **método de pago** (efectivo, tarjeta, transferencia/Nequi/Daviplata u otro) y toca **Cobrar**.
4. **El inventario se descuenta automáticamente.** No registres salida por las ventas.

Si te equivocas en una venta, pide al administrador que la **anule**: el stock se devuelve solo.

**Caja del día (productos + canchas)**

| Cobrar una reserva | Caja del día |
|---|---|
| <img src="img/operador-15-cobrar-reserva.jpg" width="240"> | <img src="img/operador-16-caja.jpg" width="240"> |

Debajo del punto de venta están las **ventas realizadas**. Elige el periodo con **Desde** y **Hasta** o con un atajo (*Hoy*, *Ayer*, *Últimos 7 días*, *Últimos 30 días*, *Este mes*, *Mes anterior*); por defecto muestra hoy. Verás:
- **Productos**, **Canchas** y **Total** del periodo, y si elegiste varios días, los **ingresos de cada día**.
- **Caja por método de pago**, para cuadrar el efectivo y las transferencias al cierre.
- **Reservas por cobrar:** las reservas del día que aún no han pagado. Toca **💵 Cobrar**, elige el método y listo.
- **Reservas cobradas** y, al final, las **ventas de productos** del día.

> Un producto sin stock aparece deshabilitado. Si sí lo tienes, falta registrar su **entrada** en Inventario.

### B.6 Inventario

| Stock de la sede | Registrar entrada | Conteo físico |
|---|---|---|
| <img src="img/operador-10-inventario.jpg" width="230"> | <img src="img/operador-11-entrada.jpg" width="230"> | <img src="img/operador-12-conteo.jpg" width="230"> |

Cada producto muestra su **stock** y su **mínimo**. Si aparece la etiqueta roja **Bajo**, hay que pedir más.

| Botón | Cuándo usarlo | Qué escribes |
|---|---|---|
| **+ Entrada** | Llega mercancía (compra a proveedor, traslado) | Cantidad recibida y motivo |
| **− Salida** | Producto dañado, vencido, consumo interno o regalo. **No para ventas.** | Cantidad y **motivo obligatorio** |
| **Conteo** | Al cerrar el turno o el día, para cuadrar con lo físico | La **cantidad que contaste**; el sistema calcula y registra la diferencia |

**Movimientos del día**

<img src="img/operador-13-movimientos.jpg" width="250" align="right">

Debajo del stock está el **kardex**: cada entrada, salida, venta, ajuste y anulación, con hora, cantidad (verde suma, rojo resta), stock final, motivo y usuario. Cambia el día con la fecha.

**Rutina recomendada de cierre:**
1. Haz **Conteo** de los productos que más se mueven (bebidas, snacks).
2. Revisa que no haya diferencias grandes. Si las hay, informa al administrador.
3. Revisa los productos marcados **Bajo**.

<br clear="right">

### B.7 Menú "Más"

<img src="img/operador-14-menu-mas.jpg" width="240" align="right">

- **Cambiar contraseña:** pide la actual y la nueva (mínimo 8 caracteres). Al cambiarla se cierra tu sesión en los demás dispositivos.
- **Salir:** cierra la sesión en este dispositivo.

<br clear="right">

### B.8 Preguntas frecuentes

**"Sesión expirada o cerrada, ingresa de nuevo"**: la sesión dura 12 horas. También se cierra si el administrador cambió tu sede, tu rol o tu contraseña. Vuelve a ingresar.

**No me llegó el WhatsApp de una reserva.** Revisa **Inicio → Por confirmar**: ahí están siempre todas las reservas pendientes, aunque el aviso falle.

**"Ese horario ya está reservado".** Otra reserva ocupa ese horario. Revisa la agenda y elige otra hora o cancha.

**"Stock insuficiente".** El sistema no deja vender más de lo que hay. Registra la entrada que falta o haz un conteo.

**Me equivoqué en una venta.** Pide al administrador que la anule; el stock se devuelve solo.

**¿Puedo ver otra sede?** No. Cada operador ve solo su sede. El administrador ve todas.

**Demasiados intentos al ingresar.** Tras varios intentos fallidos se bloquea el ingreso unos 15 minutos. Si olvidaste la contraseña, pide al administrador que te asigne una nueva.
