# Manual del administrador — Canchas Control

**Versión 1.2 · Noviembre 2026**

Para quien configura y supervisa el negocio: sedes, canchas, personal, productos, reportes, seguridad y mantenimiento. El trabajo diario de las sedes (confirmar reservas, vender, inventario) está en el [Manual de usuario](MANUAL-USUARIO.md); el administrador puede hacer todo lo de ese manual en **todas** las sedes.

**Contenido**
1. [Puesta en marcha](#1-puesta-en-marcha)
2. [Configuración inicial](#2-configuración-inicial)
3. [Avisos de WhatsApp al coordinador](#3-avisos-de-whatsapp-al-coordinador)
4. [Página de inicio y política de datos](#4-página-de-inicio-y-política-de-datos)
5. [Supervisión diaria](#5-supervisión-diaria)
6. [Gestión del personal](#6-gestión-del-personal)
7. [Reportes y Power BI](#7-reportes-y-power-bi)
8. [Abrir una sede nueva](#8-abrir-una-sede-nueva)
9. [Seguridad operativa](#9-seguridad-operativa)
10. [Respaldos y restauración](#10-respaldos-y-restauración)
11. [Actualizaciones](#11-actualizaciones)
12. [Solución de problemas](#12-solución-de-problemas)
13. [Referencia de variables de entorno](#13-referencia-de-variables-de-entorno)

---

## 1. Puesta en marcha

### 1.1 Opciones de instalación

| Opción | Para quién | Cómo |
|---|---|---|
| **Render (recomendada)** | Sin servidor propio | Blueprint con `render.yaml`: crea la app y la base de datos con un clic |
| **Docker** | Con servidor propio | `docker compose up -d` |
| **Manual** | Desarrollo | Node.js 20+ y PostgreSQL 13+ |

Los pasos detallados de cada opción están en el [README](../README.md), secciones 1 a 3.

### 1.2 Render paso a paso
1. Crea una cuenta en [render.com](https://render.com) y conecta tu GitHub.
2. **New + → Blueprint** → elige el repositorio y la rama principal.
3. Escribe `ADMIN_EMAIL` (tu correo de ingreso) y `ADMIN_PASSWORD` (mínimo 10 caracteres) → **Apply**.
4. Unos minutos después tendrás la dirección pública (ej. `https://canchas-control.onrender.com`):
   - Clientes: `/`
   - Empleados: `/app`
5. **Dominio propio** (recomendado): en el servicio, *Settings → Custom Domains*. Pon también `APP_URL=https://tu-dominio` en *Environment* para que los enlaces del WhatsApp apunten ahí.

### 1.3 Primer ingreso
1. Entra a `/app` con `ADMIN_EMAIL` y `ADMIN_PASSWORD`.
2. **Cambia la contraseña** de inmediato (botón *Contraseña* arriba a la derecha).
3. Si instalaste sin definir `ADMIN_PASSWORD` (solo fuera de producción), la contraseña se generó sola y se mostró **una vez** en el registro del servidor.

> **Nunca uses los datos demo en producción** (`npm run db:demo`): crean operadores con claves conocidas. El sistema lo bloquea en modo producción.

---

## 2. Configuración inicial

Orden recomendado: **sedes → canchas → productos → usuarios → stock inicial → mínimos**.

<img src="img/admin-02-sedes-usuarios.jpg" width="820">

### 2.1 Sedes
**Sedes y usuarios → + Sede** (o **Editar**).

<img src="img/admin-03-editar-sede.jpg" width="620">

| Campo | Notas |
|---|---|
| Nombre | Único, ej. "Sede Norte" |
| Dirección y teléfono | Se muestran en la página de clientes. La dirección abre Google Maps. |
| Abre / Cierra | Horario en que se puede reservar (ej. 8:00 a 23:00) |
| **WhatsApp del coordinador** | Celulares que reciben cada reserva web de la sede (ver sección 3) |
| Activa | Desmárcala para dejar de ofrecer la sede sin borrar su historia |

Al crear una sede, se crea su inventario con todos los productos del catálogo en 0.

### 2.2 Canchas
**+ Cancha**: sede, nombre, tipo (**Fútbol 5** o **Fútbol 8**), **precio por hora** y si está activa.

<img src="img/admin-05-nueva-cancha.jpg" width="620">

- El precio de una reserva = precio por hora × duración, y queda fijo en la reserva aunque después cambies la tarifa.
- Desactivar una cancha la quita de la página de clientes y de la agenda, sin borrar sus reservas pasadas.

### 2.3 Productos (catálogo único para todas las sedes)
**Productos → + Producto**.

<img src="img/admin-07-nuevo-producto.jpg" width="620">

| Campo | Notas |
|---|---|
| SKU / código | Único; se guarda en mayúsculas |
| Nombre y categoría | La categoría agrupa los productos en el punto de venta |
| Precio de venta | El que se cobra |
| Costo | Para calcular el margen en los reportes |
| Stock mínimo por sede | Umbral de la alerta "Bajo" (se puede ajustar por sede después) |
| Activo | Inactivo = deja de aparecer en ventas e inventario |

Un producto nuevo aparece en **todas las sedes con stock 0**: luego registra su entrada.

<img src="img/admin-06-productos.jpg" width="820">

> **Servicios** como alquiler de petos se crean como producto. Si no manejas stock real, registra una entrada grande (ej. 9999).

### 2.4 Usuarios del personal
**+ Usuario** (sección 6).

### 2.5 Stock inicial y mínimos
1. Elige la sede en el selector superior → **Inventario**.
2. Por cada producto: **+ Entrada** con lo que hay físicamente (motivo "Inventario inicial").
3. Ajusta el **Mín.** de cada producto por sede según su rotación.

---

## 3. Avisos de WhatsApp al coordinador

Cada reserva hecha por un cliente en la web envía un WhatsApp a los números configurados en su sede, con cliente, celular, cancha, fecha, hora, valor, código y enlace directo al panel. El coordinador contacta al cliente y confirma a mano (ver el [Manual de usuario, B.2](MANUAL-USUARIO.md#b2-confirmar-reservas-web-tarea-principal-del-coordinador)).

### 3.1 Configurar los números
**Sedes y usuarios → Editar sede → WhatsApp del coordinador.** Uno o varios celulares separados por coma (ej. `3001234567, 3109876543`). Pon el coordinador de la sede y, si quieres, el tuyo.

### 3.2 Activar el envío (una sola vez)
El envío usa la API oficial de WhatsApp de Meta. Resumen (guía completa en el [README, sección 8](../README.md)):
1. Cuenta de negocio en Meta Business y app de tipo *Empresa* con el producto WhatsApp.
2. Un número **sin WhatsApp instalado** como remitente; copia su **Identificador del número de teléfono**.
3. Un **token permanente** de un usuario del sistema.
4. La plantilla **`nueva_reserva`** (categoría Utilidad, idioma Español), aprobada por Meta.
5. En el servidor: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` y, si aplica, `WHATSAPP_PAIS` y `APP_URL`. Reinicia.

Al arrancar, el registro del servidor dice `avisos WhatsApp: meta`. Si dice `desactivado`, faltan las claves.

### 3.3 Control de costos
- Es un mensaje por reserva web y por número configurado.
- Tope de **300 mensajes en 24 h** (`WHATSAPP_MAX_DIA`) para protegerte de abusos.
- Cada envío (exitoso o fallido, con el motivo) queda en la tabla `whatsapp_envios`.
- Aunque un aviso falle, la reserva aparece en **Inicio → Por confirmar**.

---

## 4. Página de inicio y política de datos

### 4.1 Fotos y textos
Sin programar, desde la web de GitHub:
- **Fotos** en `public/img/` (portada horizontal de ~1600×900 px) y `public/img/galeria/` (~1200×800 px, menos de 500 KB cada una). Nombres sin espacios ni tildes.
- **Textos** en `public/home.json`: `nombre`, `eslogan`, `whatsapp`, `instagram`, `facebook`, `portada`, `galeria` (foto y título) y `servicios`.

Las sedes, horarios y precios **no** se escriben ahí: salen de la configuración del panel. Al guardar en GitHub, Render publica de nuevo en un par de minutos.

### 4.2 Política de tratamiento de datos (obligatoria)
- Completa `responsable_datos` en `public/home.json` (razón social, NIT, email, dirección, teléfono). Se muestra en `/privacidad`.
- **Hazla revisar por tu abogado o contador** (Ley 1581 de 2012 en Colombia).
- El cliente debe aceptarla para reservar; la fecha de aceptación queda guardada en `clientes.acepto_datos_en`.
- **Solicitudes de los titulares** (consulta, corrección, borrado): respóndelas en máximo 10 días hábiles (consultas) o 15 (reclamos). El borrado se hace hoy directamente en la base de datos; pide ayuda técnica si no tienes experiencia.

---

## 5. Supervisión diaria

<img src="img/admin-01-inicio.jpg" width="820">

- **Selector de sede** (arriba): *Todas las sedes* o una en particular. Filtra todas las pestañas.
- **Inicio:** reservas por confirmar de todas las sedes, reservas activas, horas reservadas, ingreso por canchas, ventas de productos, comparativo por sede, más vendidos y stock bajo el mínimo.
- **Reservas:** agenda por sede (si eliges *Todas*, muestra la primera sede; cambia con el selector).
- **Historial:** en el detalle de cada reserva, *Historial de cambios* muestra quién la creó, confirmó, canceló o marcó pagada. También está disponible para Power BI.

### 5.1 Anular una venta
**Ventas** → elige la fecha → **Anular** en la venta equivocada. El stock vuelve solo (queda como "anulación" en el kardex) y la venta queda tachada, nunca se borra. Solo el administrador puede anular.

<img src="img/admin-08-ventas-anular.jpg" width="820">

### 5.2 Revisiones recomendadas

| Frecuencia | Qué revisar |
|---|---|
| Diaria | Reservas por confirmar sin atender, stock bajo, ventas anuladas |
| Semanal | Diferencias en los conteos de inventario (kardex), reservas "No asistió" |
| Mensual | Reportes en Power BI, costo de WhatsApp (`whatsapp_envios`), usuarios activos |

---

## 6. Gestión del personal

<img src="img/admin-04-nuevo-usuario.jpg" width="620">

| Rol | Puede | No puede |
|---|---|---|
| **Operador** | Reservas, ventas e inventario **de su sede** | Ver otras sedes, crear productos o usuarios, anular ventas, ver reportes |
| **Administrador** | Todo, en todas las sedes | — |

**Crear un usuario:** *Sedes y usuarios → + Usuario* → nombre, email (será su usuario), rol, sede (obligatoria para operador) y contraseña inicial (mínimo 8 caracteres). Entrégale la clave por un canal privado y pídele cambiarla al primer ingreso.

**Cuando alguien deja de trabajar contigo:** **Editar → desmarca Activo.** Su sesión se cierra **al instante** en todos sus dispositivos y no puede volver a entrar. No lo borres: su nombre debe seguir en el historial de ventas y movimientos.

**Cambiar de sede o de rol:** al guardar, su sesión se cierra y debe ingresar de nuevo.

**Olvidó la contraseña:** **Editar** → escribe una nueva en *Nueva contraseña*. Sus sesiones abiertas se cierran.

**Buenas prácticas:** un usuario por persona, nunca compartido (así el historial dice quién hizo qué); pocos administradores; revisar la lista de usuarios activos cada mes.

---

## 7. Reportes y Power BI

<img src="img/admin-09-reportes-bi.jpg" width="820">

### 7.1 Descargar CSV (Excel)
**Reportes / BI** → elige el rango de fechas → **⬇ CSV** del dataset. Si eliges una sede arriba, se filtra por ella.

| Dataset | Contenido |
|---|---|
| `reservas` | Una fila por reserva: sede, cancha, tipo, fecha, hora, día de la semana, horas, estado, precio, pago, origen y cliente |
| `ventas` | Una fila por producto vendido: cantidad, precio, costo, margen, método de pago, vendedor y si fue anulada |
| `inventario` | Stock actual por sede, mínimo, alerta y valor a costo |
| `movimientos` | Kardex: entradas, salidas, ventas, ajustes y anulaciones |
| `canchas` | Canchas por sede con precio y horario |
| `historial` | Cambios de cada reserva: quién, qué y cuándo |

### 7.2 Conectar Power BI
- **Opción A, directa a PostgreSQL (recomendada):** define `BI_DB_PASSWORD` y reinicia; se crea el usuario de solo lectura `powerbi_reader`, limitado a las vistas del esquema `bi`. En Power BI: *Obtener datos → PostgreSQL*.
- **Opción B, conector Web (sin abrir la base):** *Obtener datos → Web* con `https://tu-dominio/api/bi/reservas?format=csv&api_key=TU_BI_API_KEY`. Filtros: `desde`, `hasta` (AAAA-MM-DD) y `sede_id`. La clave está en la variable `BI_API_KEY` (en Render se genera sola).

**Ideas de tablero:** ocupación por cancha, hora y día de la semana; ingresos por sede; Fútbol 5 vs Fútbol 8; porcentaje de reservas web; tasa de "no asistió"; margen por categoría; rotación de inventario.

> Si sospechas que la `BI_API_KEY` se filtró, cámbiala en las variables de entorno y actualiza la conexión de Power BI.

---

## 8. Abrir una sede nueva

- [ ] Crear la sede con horario, dirección, teléfono y **WhatsApp del coordinador**
- [ ] Crear sus canchas con tipo y precio
- [ ] Crear el usuario del coordinador u operador, asignado a la sede
- [ ] Registrar el stock inicial (+ Entrada) y ajustar los mínimos
- [ ] Hacer una reserva de prueba desde la web y verificar que llega el WhatsApp
- [ ] Hacer una venta de prueba y anularla
- [ ] Agregar fotos de la sede en `public/img/galeria/` y `home.json`
- [ ] Instalar el panel en el celular del coordinador (*Agregar a pantalla de inicio*)

No hay que instalar nada adicional: todas las sedes comparten la misma aplicación y base de datos.

---

## 9. Seguridad operativa

La plataforma ya incluye cifrado de contraseñas, sesiones que se cortan al desactivar usuarios, aislamiento por sede, límites contra fuerza bruta y abuso, CSP y más. El detalle y la última prueba de intrusión están en [docs/AUDITORIA-SEGURIDAD.md](AUDITORIA-SEGURIDAD.md).

**Lo que depende de ti:**
1. Contraseña de administrador larga y única; no la compartas.
2. Desactivar de inmediato a quien deje la empresa.
3. Variables secretas (`JWT_SECRET`, `ADMIN_PASSWORD`, `WHATSAPP_TOKEN`, `BI_API_KEY`, `DB_PASSWORD`) solo en el panel de Render o en el `.env` del servidor. **Nunca** en GitHub, chats o correos.
4. Respaldos diarios (sección 10).
5. Pedir a los coordinadores que no confirmen reservas sin hablar con el cliente.
6. Repetir la prueba de seguridad tras cambios grandes o cada 6 meses.

---

## 10. Respaldos y restauración

**Render:** los planes de pago de PostgreSQL incluyen respaldos automáticos. Revisa en el panel de la base la retención y cómo restaurar.

**Docker — respaldo manual o programado (diario):**

```bash
docker compose exec db pg_dump -U canchas canchas > respaldo-$(date +%F).sql
```

**Restaurar** (en una base vacía; **reemplaza los datos actuales**):

```bash
docker compose exec -T db psql -U canchas canchas < respaldo-2026-11-30.sql
```

Guarda copias fuera del servidor (nube o disco externo), cifradas si es posible, y **prueba restaurar** un respaldo al menos una vez cada 3 meses.

---

## 11. Actualizaciones

- **Render:** cada cambio que se sube a la rama conectada se publica solo. La base de datos se actualiza automáticamente al arrancar (los cambios son seguros y no borran datos).
- **Docker:**

```bash
git pull
```

```bash
docker compose up -d --build
```

- **Dependencias:** revisa vulnerabilidades una vez al mes con `npm audit`.

---

## 12. Solución de problemas

| Síntoma | Causa probable | Solución |
|---|---|---|
| La app no arranca: *"JWT_SECRET es obligatorio…"* | Falta el secreto o tiene menos de 32 caracteres | Defínelo (`openssl rand -hex 32`); en Render se genera solo |
| No arranca: *"define ADMIN_PASSWORD…"* | Primera instalación sin clave de admin o clave débil | Define `ADMIN_PASSWORD` de 10+ caracteres |
| No arranca: *"define WHATSAPP_TOKEN y WHATSAPP_PHONE_ID"* | Pusiste una de las dos claves de WhatsApp | Pon ambas o ninguna |
| No llegan los WhatsApp | Sede sin número, plantilla no aprobada, token vencido o tope diario alcanzado | Revisa la sede, la tabla `whatsapp_envios` (columna `error`) y el registro del servidor |
| Un empleado no puede entrar | Usuario inactivo, clave errada o bloqueo por intentos (15 min) | Verifica que esté activo y asígnale una nueva clave |
| "Ese horario ya está reservado" | Hay una reserva que se cruza | Revisa la agenda; las canceladas no bloquean |
| La hora del día está corrida | Zona horaria incorrecta | Ajusta `APP_TZ` (ej. `America/Bogota`) y reinicia |
| Los límites de intentos bloquean a todos | Proxy delante sin `TRUST_PROXY` | Define `TRUST_PROXY=1` si usas Nginx o Cloudflare (en Render es automático) |
| Power BI no conecta | Sin `BI_DB_PASSWORD`, puerto cerrado o clave errada | Usa la opción B (conector Web) o revisa la red y la clave |

---

## 13. Referencia de variables de entorno

| Variable | Obligatoria | Descripción |
|---|---|---|
| `DATABASE_URL` | Sí (sin Docker) | Conexión a PostgreSQL |
| `DATABASE_SSL` | No | `true` para bases en la nube que exigen SSL |
| `DB_PASSWORD` | Sí (Docker) | Clave de la base en docker-compose |
| `NODE_ENV` | Sí en producción | `production` activa las protecciones estrictas |
| `PORT` | No | Puerto (por defecto 3000) |
| `JWT_SECRET` | Sí en producción | Secreto de sesiones, 32+ caracteres |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Sí al instalar | Primer administrador (solo si aún no existe ninguno) |
| `APP_TZ` | No | Zona horaria del negocio (por defecto `America/Bogota`) |
| `APP_URL` | Recomendada | Dirección pública para los enlaces del WhatsApp |
| `TRUST_PROXY` | No | `1` si hay un proxy delante; automático en Render |
| `AUTO_CONFIRMAR_WEB` | No | `true` = las reservas web quedan confirmadas sin intervención |
| `HORAS_MIN_CANCELACION` | No | Anticipación para cancelar en línea (por defecto 2) |
| `MAX_DIAS_RESERVA` | No | Días a futuro que se puede reservar en la web (por defecto 60) |
| `MAX_PENDIENTES_TELEFONO` | No | Reservas web pendientes por celular (por defecto 3) |
| `LIMITE_RESERVAS_15MIN` | No | Reservas públicas por dispositivo cada 15 min (por defecto 20) |
| `WHATSAPP_TOKEN` / `WHATSAPP_PHONE_ID` | Para avisos | Credenciales de la API de Meta |
| `WHATSAPP_PAIS` | No | Indicativo para celulares de 10 dígitos (por defecto 57) |
| `WHATSAPP_IDIOMA` | No | Idioma de la plantilla (por defecto `es`) |
| `WHATSAPP_PLANTILLA_RESERVA` | No | Nombre de la plantilla (por defecto `nueva_reserva`) |
| `WHATSAPP_MAX_DIA` | No | Tope de avisos en 24 h (por defecto 300) |
| `WHATSAPP_MODO` | No | `meta`, `prueba` o `desactivado` (normalmente automático) |
| `BI_API_KEY` | Para BI web | Clave del conector Web de Power BI |
| `BI_DB_PASSWORD` | Para BI directo | Crea el usuario de solo lectura `powerbi_reader` |
