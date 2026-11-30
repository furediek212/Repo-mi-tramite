# ⚽ Canchas Control

Plataforma web para administrar un negocio de canchas de **fútbol 5 y fútbol 8** con **varias sedes**:

| Necesidad | Cómo la resuelve |
|---|---|
| Página de inicio | `/` con fotos de las canchas, sedes con horarios y precios, servicios y botón de WhatsApp. Se personaliza editando `public/home.json`. |
| Reserva de canchas por clientes | Página pública `/reservar` donde el cliente elige sede, tipo (F5/F8), cancha, fecha y hora, y recibe un **código de reserva**. Puede consultar o cancelar con código + celular. |
| Control de reservas | Agenda visual por sede y día (`/app` → Reservas). Confirmar, marcar pagada, jugada, no asistió o cancelar. La base de datos **impide reservas dobles**. |
| Ventas | Punto de venta simple: tocar productos → cobrar. **Descuenta el inventario automáticamente**. |
| Inventario | Stock por sede, entradas (compras), salidas (daños, consumo), conteo físico (ajuste), alertas de stock mínimo y kardex de movimientos con usuario y hora. |
| Información centralizada | Una sola base de datos para todas las sedes. Todos los empleados ven la misma información en tiempo real. |
| Roles | **Admin**: todas las sedes, catálogo, usuarios, reportes, anular ventas. **Operador**: solo su sede (reservas, ventas, inventario). |
| Crecer a más sedes | Abrir una sede es un formulario: se crea con su inventario listo. No hay que instalar nada nuevo. |
| Power BI | Vistas SQL listas (`bi.*`) + usuario de solo lectura, o URLs CSV/JSON con API key. |

---

## 1. Instalación rápida (Docker – recomendado)

Requisitos: un servidor o PC con [Docker](https://docs.docker.com/get-docker/).

```bash
cp .env.example .env
```

Edita `.env` (como mínimo `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `APP_TZ`) y luego:

```bash
docker compose up -d
```

Listo:

- Página de inicio: `http://TU-SERVIDOR:3000/`
- Clientes reservan en: `http://TU-SERVIDOR:3000/reservar`
- Empleados ingresan en: `http://TU-SERVIDOR:3000/app`

Al arrancar, la app crea/actualiza las tablas sola. No hay migraciones manuales.

> **¿Quieres probar con datos de ejemplo?** (2 sedes, 3 canchas c/u, productos y 2 operadores):
>
> ```bash
> docker compose exec app node db/init.js --demo
> ```
>
> Operadores demo: `operador.norte@canchas.local` / `operador.sur@canchas.local`, clave `operador1234`.

## 2. Instalación en la nube (sin servidor propio)

### Render con un clic (recomendado)

El archivo `render.yaml` crea la app y la base de datos ya conectadas:

1. Crea una cuenta en [render.com](https://render.com) y conecta tu GitHub.
2. **New + → Blueprint** → elige este repositorio (rama `main`).
3. Escribe `ADMIN_EMAIL` y `ADMIN_PASSWORD` cuando te los pida → **Apply**.
4. En unos minutos tendrás una URL tipo `https://canchas-control.onrender.com`. Puedes conectar tu propio dominio en *Settings → Custom Domains*.

La clave `BI_API_KEY` para Power BI se genera sola: la ves en *Environment* del servicio.

### Otros proveedores

Funciona en cualquier servicio que corra Node.js + PostgreSQL. Ejemplo sencillo:

1. Crea una base PostgreSQL administrada (Supabase, Neon, Render, Railway, Azure Database for PostgreSQL…) y copia su URL de conexión.
2. Crea un servicio web Node.js desde este repositorio (Render, Railway, Azure App Service…).
   - Comando de inicio: `npm start`
   - Variables de entorno: las de `.env.example`, con `DATABASE_URL` de tu base y `DATABASE_SSL=true`.
3. Comparte con tus clientes la URL pública (puedes ponerla en Instagram, WhatsApp Business o Google Maps).

## 3. Instalación manual (desarrollo)

Requisitos: Node.js 20+ y PostgreSQL 13+.

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npm run db:demo
```

```bash
npm run dev
```

Pruebas automáticas (usan una base aparte que **se borra**: `TEST_DATABASE_URL`, por defecto `canchas_test`):

```bash
npm test
```

---

## 4. Página de inicio: tus fotos y textos

Todo se cambia sin programar, en dos lugares:

**1. Fotos** → carpeta `public/img/`
- `portada.jpg`: la foto grande de arriba. Ideal horizontal, de unos 1600×900 px.
- `galeria/`: las fotos de las canchas. Horizontales, de unos 1200×800 px y menos de 500 KB cada una (puedes achicarlas gratis en [squoosh.app](https://squoosh.app)).
- Usa nombres sin espacios ni tildes: `cancha-f5-norte.jpg`.

**2. Textos** → archivo `public/home.json`
- `nombre`, `eslogan`, `whatsapp` (con indicativo del país, sin + ni espacios: `573001234567`), `instagram`, `facebook`.
- `portada`: ruta de la foto principal, por ejemplo `"img/portada.jpg"`.
- `galeria`: una línea por foto con su ruta y título, por ejemplo `{ "foto": "img/galeria/cancha-f5-norte.jpg", "titulo": "Cancha F5 · Sede Norte" }`.
- `servicios`: lo que ofreces (ícono, título, texto). Borra los que no apliquen.

Las sedes, horarios y precios **no** se escriben aquí: salen solos de lo que configures en el panel.

Desde la web de GitHub: entra a la carpeta → **Add file → Upload files** para subir fotos, y el ícono ✏️ para editar `home.json`. Al guardar (commit), Render vuelve a publicar la página sola en un par de minutos.

## 5. Uso diario

### Primer ingreso (admin)
1. Entra a `/app` con `ADMIN_EMAIL` / `ADMIN_PASSWORD` y cambia la contraseña (botón *Contraseña*).
2. **Sedes y usuarios** → crea tus sedes (horario de apertura/cierre), sus canchas (F5/F8, precio por hora) y los usuarios de tus empleados.
3. **Productos** → crea el catálogo (bebidas, snacks, alquiler de petos, balones…). Queda disponible en todas las sedes.
4. **Inventario** → registra la *Entrada* inicial de cada producto en cada sede.

### Operador (turno en la sede)
- **Reservas**: ver la agenda del día, confirmar las reservas web pendientes, crear reservas de mostrador/teléfono haciendo clic en un espacio libre, marcar pagos.
- **Ventas**: tocar productos, elegir método de pago, *Cobrar*. El stock baja solo.
- **Inventario**: *+ Entrada* cuando llega mercancía, *− Salida* para daños/vencidos/consumo interno, *Conteo* al cierre para cuadrar con lo físico (el sistema registra la diferencia).

### Admin
- Ve **todas las sedes** o filtra una en el selector superior.
- **Inicio**: reservas, horas, ingresos por canchas y productos, top de ventas, alertas de stock.
- Puede **anular ventas** (el stock se devuelve) y definir el **stock mínimo** de alerta por sede.

---

## 6. Conectar Power BI

### Opción A — Conexión directa a PostgreSQL (recomendada)

1. En `.env` define `BI_DB_PASSWORD=una-clave` y reinicia la app: se crea el usuario **`powerbi_reader`**, que **solo puede leer** las vistas del esquema `bi`.
2. Power BI Desktop → **Obtener datos → Base de datos PostgreSQL**.
   - Servidor: `TU-SERVIDOR:5432` · Base de datos: `canchas`
   - Usuario: `powerbi_reader` · Contraseña: la de `BI_DB_PASSWORD`
3. Selecciona las vistas:

| Vista | Contenido |
|---|---|
| `bi.reservas` | Una fila por reserva: sede, cancha, tipo F5/F8, fecha, hora, día de la semana, horas, estado, precio, pagado, origen (web/mostrador/teléfono), cliente. |
| `bi.ventas_detalle` | Una fila por producto vendido: fecha, sede, producto, categoría, cantidad, precio, costo, **margen**, método de pago, vendedor, anulada. |
| `bi.inventario_actual` | Stock por sede y producto, mínimo, bajo mínimo, valor del inventario a costo. |
| `bi.movimientos_inventario` | Kardex: entradas, salidas, ventas, ajustes y anulaciones con usuario y hora. |
| `bi.canchas` | Catálogo de canchas por sede con precio y horario. |

Ideas de tableros: ocupación por cancha/hora/día, ingresos por sede, F5 vs F8, % reservas web, no-shows, margen por categoría, rotación de inventario.

### Opción B — Conector Web (sin exponer la base de datos)

1. Define `BI_API_KEY` en `.env`.
2. Power BI → **Obtener datos → Web** y pega:

```
https://TU-SERVIDOR/api/bi/reservas?format=csv&api_key=TU_BI_API_KEY
```

Datasets: `reservas`, `ventas`, `inventario`, `movimientos`, `canchas`, `historial`.
Filtros opcionales: `desde=YYYY-MM-DD`, `hasta=YYYY-MM-DD`, `sede_id=N`. Sin `format=csv` devuelve JSON.
También puedes enviar la clave en el encabezado `X-API-Key`.

Desde el panel (`/app` → **Reportes / BI**) el admin puede descargar los mismos datos en CSV para Excel.

---

## 7. Arquitectura

```
Clientes (navegador/celular) ──► /            Inicio con fotos, sedes y precios
                             ──► /reservar    Reserva en línea
Empleados (admin/operador)   ──► /app         Panel (reservas, ventas, inventario, config)
                                   │
                         Node.js + Express (API REST /api/...)
                                   │
                              PostgreSQL ◄──── Power BI (vistas bi.*, usuario solo lectura)
```

- `src/` API: `routes/publico.js` (reservas clientes), `routes/reservas.js`, `routes/ventas.js`, `routes/inventario.js`, `routes/config.js` (sedes, canchas, usuarios, productos), `routes/dashboard.js`, `routes/bi.js`.
- `db/schema.sql` esquema completo e idempotente (incluye las vistas BI). `db/init.js` lo aplica al arrancar.
- `public/` interfaz web sin dependencias ni compilación.
- Multi-sede: todas las tablas operativas llevan `sede_id`; el operador queda restringido a su sede en el servidor (no solo en la pantalla).
- Seguridad: ver sección 9.

### API principal

| Método | Ruta | Quién |
|---|---|---|
| GET | `/api/public/sedes` · `/api/public/disponibilidad?cancha_id&fecha` | Público |
| POST | `/api/public/reservas` · `/api/public/reservas/:codigo/cancelar` | Público |
| POST | `/api/auth/login` | Empleados |
| GET/POST/PATCH | `/api/reservas` | Admin, operador (su sede) |
| GET/POST | `/api/ventas` · POST `/api/ventas/:id/anular` (admin) | Admin, operador |
| GET | `/api/inventario` · GET/POST `/api/inventario/movimientos` | Admin, operador |
| GET/POST/PUT | `/api/sedes` `/api/canchas` `/api/usuarios` `/api/productos` | Admin (lectura para operador) |
| GET | `/api/dashboard` | Admin, operador |
| GET | `/api/bi/:dataset` | Admin o `BI_API_KEY` |

## 8. Confirmación de reservas por WhatsApp

Para evitar reservas falsas, cuando un cliente reserva desde la web:

1. El horario queda **apartado 10 minutos** y le llega un **código de 6 dígitos a su WhatsApp**.
2. El cliente escribe el código en la página → la reserva pasa a *Pendiente* (o *Confirmada* si `AUTO_CONFIRMAR_WEB=true`) y recibe un WhatsApp de "reserva recibida".
3. Si no lo escribe a tiempo, se equivoca 5 veces o corrige su número, el horario **se libera solo** (estado *Expirada*).
4. Cuando un empleado confirma una reserva web, el cliente recibe otro WhatsApp de "reserva confirmada".

Protecciones: un número solo puede apartar un horario a la vez, máximo 5 códigos por número por hora, 3 envíos por reserva con 60 s entre reenvíos, y el código se guarda cifrado. Las reservas de mostrador/teléfono que crean los empleados no piden código.

### Activarlo (una sola vez, ~1 hora + aprobación de Meta)

Se usa la **API oficial de WhatsApp de Meta** (WhatsApp Cloud API). Necesitas un número de celular que **no** esté usando la app de WhatsApp normal ni WhatsApp Business (puede ser una SIM nueva).

1. Crea una cuenta en [business.facebook.com](https://business.facebook.com) (Meta Business Suite) con los datos de tu negocio.
2. En [developers.facebook.com](https://developers.facebook.com) → **Mis apps → Crear app → tipo "Empresa"** → agrega el producto **WhatsApp**.
3. En **WhatsApp → Configuración de la API**, agrega y verifica tu número. Copia el **Identificador del número de teléfono** → `WHATSAPP_PHONE_ID`.
4. En Meta Business Suite → **Configuración del negocio → Usuarios del sistema**, crea un usuario del sistema (rol administrador), asígnale la app y genera un **token permanente** con los permisos `whatsapp_business_messaging` y `whatsapp_business_management` → `WHATSAPP_TOKEN`.
5. En **WhatsApp Manager → Plantillas de mensajes**, crea estas dos plantillas en idioma **Español (es)** y espera la aprobación (minutos a 1 día):

   **`codigo_reserva`** — categoría **Autenticación**, con botón **Copiar código**. Meta genera el texto: *"{{1}} es tu código de verificación."*

   **`aviso_reserva`** — categoría **Utilidad**, cuerpo:
   ```
   Hola {{1}}, tu reserva está {{2}}.
   📍 {{3}} · {{4}}
   📅 {{5}} a las {{6}}
   Código de reserva: {{7}}
   Si no puedes asistir, cancélala desde nuestra página con este código.
   ```

6. Pon `WHATSAPP_TOKEN` y `WHATSAPP_PHONE_ID` en las variables de entorno (en Render: *Environment*) y reinicia. Al arrancar, el registro dice `WhatsApp: meta`.

**Costo:** Meta cobra por cada plantilla enviada según el país (los mensajes de autenticación y utilidad cuestan unos pocos centavos de dólar cada uno en Latinoamérica; revisa la tarifa vigente en la página de precios de WhatsApp Business). Cada reserva web usa normalmente 2 mensajes (código + aviso) y uno más si la confirma un empleado. La tabla `whatsapp_envios` registra cada envío para que controles el gasto.

**Sin configurar:** en desarrollo funciona en *modo prueba* (el código aparece en pantalla y en la consola del servidor); en producción las reservas web no piden código, como antes, y el servidor muestra un aviso al arrancar.

## 9. Seguridad

| Tema | Qué hace la plataforma |
|---|---|
| Contraseñas | Cifradas con bcrypt (nadie puede leerlas). Mínimo 8 caracteres. El login no revela si un email existe. |
| Sesiones | Duran 12 h y se verifican contra la base en cada acción: **desactivar un empleado, cambiarle rol o sede, o resetear su clave lo saca al instante**. Cambiar tu contraseña cierra tus otras sesiones. |
| Permisos | El operador solo accede a su sede; se valida en el servidor, no solo en la pantalla. |
| Ataques web | Consultas SQL parametrizadas; todo texto de usuarios se muestra escapado; política CSP que solo permite nuestros propios scripts; la app no se puede incrustar en otra página; HTTPS forzado (HSTS) en producción; la API no se guarda en caché. |
| Abuso | Límite de intentos en login (30 / 15 min) y en reservas públicas (20 / 15 min) por dispositivo. **Verificación del celular por WhatsApp** antes de aceptar una reserva web (sección 8). |
| Datos íntegros | La base impide reservas dobles y stock negativo; ventas atómicas; las ventas se anulan, no se borran. |
| Trazabilidad | Kardex de inventario con usuario y hora, e **historial de cada reserva** (quién la creó, confirmó, canceló o marcó pagada). |
| Datos personales | El cliente debe aceptar la [política de tratamiento de datos](public/privacidad.html) (`/privacidad`) para reservar; se guarda la fecha de aceptación. Completa tus datos legales en `responsable_datos` de `public/home.json` y revisa el texto con tu abogado. |
| Arranque seguro | En producción la app **no arranca** si `JWT_SECRET` tiene menos de 32 caracteres o si `ADMIN_PASSWORD` falta, es corta o es la de ejemplo. Docker exige `DB_PASSWORD` y la base solo escucha en el propio servidor. |
| Power BI | Usuario `powerbi_reader` de solo lectura, limitado a las vistas `bi.*`. El conector Web exige `BI_API_KEY`. |

Recomendaciones de operación: usa contraseñas distintas por empleado (no compartidas), desactiva de inmediato a quien deje de trabajar contigo, rota `BI_API_KEY` si sospechas que se filtró y mantén los respaldos diarios.

## 10. Respaldos

Con Docker:

```bash
docker compose exec db pg_dump -U canchas canchas > respaldo-$(date +%F).sql
```

Programa ese comando a diario (cron / Programador de tareas). Las bases administradas en la nube suelen incluir respaldos automáticos.
