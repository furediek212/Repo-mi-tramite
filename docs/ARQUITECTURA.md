# Documento de arquitectura — Canchas Control

**Versión 1.3 · Diciembre 2026**

## 1. Propósito y alcance

Canchas Control es una plataforma web **multi-sede** para un negocio de canchas de fútbol 5 y fútbol 8. Cubre:

- **Reservas** de clientes (web pública) y del personal (mostrador/teléfono), con agenda por sede y bloqueo de cruces.
- **Confirmación manual** por el coordinador de cada sede, avisado por WhatsApp.
- **Tarifas por franja** (precio y horario según sede, tipo de cancha, día y hora).
- **Ventas** (punto de venta), **cobro de reservas** con caja unificada e **inventario** por sede con kardex.
- **Contenido** editable: marca (nombre, logo, color), portada, galería, fotos por cancha y textos.
- **Roles** de administrador y operador, con aislamiento por sede.
- **Exportación a BI** (Power BI, Excel).

Requisitos que guían el diseño:

| Requisito | Decisión de arquitectura |
|---|---|
| Fácil de implementar y de crecer a más sedes | Una sola aplicación y una sola base; la sede es un dato, no una instalación |
| Uso principal en celular | Interfaz web *mobile-first* instalable (PWA), sin app nativa obligatoria |
| Información centralizada | PostgreSQL único, visible en tiempo real para todo el personal |
| Datos a BI | Vistas SQL planas (`bi.*`) y exportación CSV/JSON |
| Bajo costo y mantenimiento | Pocas dependencias, sin paso de compilación, despliegue en PaaS |

## 2. Vista de contexto

```mermaid
flowchart LR
  Cliente([Cliente<br/>celular]) -->|reserva / consulta / cancela| App
  Personal([Coordinador / operador<br/>celular]) -->|agenda, ventas, inventario| App
  Admin([Administrador]) -->|configuración, reportes| App
  App[Canchas Control<br/>Node.js + Express] --> DB[(PostgreSQL)]
  App -->|aviso de nueva reserva| Meta[WhatsApp Cloud API<br/>Meta]
  Meta -->|mensaje| Coord([WhatsApp del coordinador])
  Coord -.->|enlace /app?r=CÓDIGO| App
  Personal -.->|wa.me con mensaje listo| Cliente
  PBI[Power BI / Excel] -->|vistas bi.* o /api/bi| DB
  PBI -->|CSV / JSON| App
```

## 3. Vista de contenedores

```mermaid
flowchart TB
  subgraph Navegador["Navegador (celular o PC)"]
    P1["Inicio /<br/>index.html + inicio.js"]
    P2["Reserva /reservar<br/>reservar.html + reservar.js"]
    P3["Panel /app<br/>app.html + app.js"]
    P4["Política /privacidad"]
  end
  subgraph Servidor["Servidor Node.js (Express 5)"]
    ST[Archivos estáticos<br/>public/]
    API[API REST /api/*]
    SEC[Seguridad: CSP, límites,<br/>JWT, permisos por sede]
    SVC[Servicios: reservas,<br/>whatsapp]
  end
  DB[(PostgreSQL 16<br/>tablas + vistas bi.*)]
  P1 & P2 & P3 & P4 -->|HTTPS| ST
  P1 & P2 & P3 -->|fetch JSON| API
  API --> SEC --> SVC --> DB
  SVC -->|HTTPS| WA[graph.facebook.com]
```

| Contenedor | Tecnología | Responsabilidad |
|---|---|---|
| Frontend | HTML, CSS y JavaScript sin framework ni compilación | Páginas pública y de reserva, panel de empleados, PWA |
| Backend | Node.js 20+, Express 5 | API REST, autenticación, reglas de negocio, archivos estáticos |
| Base de datos | PostgreSQL 13+ (probado en 16) | Datos operativos, restricciones de integridad, vistas BI |
| Mensajería | WhatsApp Cloud API (Meta) | Aviso de nueva reserva al coordinador |

**Dependencias de ejecución** (6): `express`, `pg`, `bcryptjs`, `jsonwebtoken`, `express-rate-limit` y `dotenv`. El frontend no tiene dependencias externas (ni CDN).

## 4. Estructura del código

```
├── src/
│   ├── server.js            Arranque: valida configuración, aplica el esquema, escucha
│   ├── app.js               Express: encabezados de seguridad, rutas, errores
│   ├── db.js                Pool de PostgreSQL, zona horaria, transacciones (tx)
│   ├── auth.js              JWT, verificación contra la BD, requiereAdmin, sedeDe()
│   ├── util.js              Validaciones, fechas locales, errores HTTP
│   ├── routes/
│   │   ├── contenido.js     Marca, textos, datos legales e imágenes (/api/contenido, /media/:id)
│   │   ├── publico.js       API pública: sedes, disponibilidad, reservar, consultar, cancelar
│   │   ├── auth.js          Login, perfil, cambio de contraseña
│   │   ├── config.js        Sedes, canchas, usuarios, productos
│   │   ├── reservas.js      Agenda, por confirmar, crear, cambiar estado, historial
│   │   ├── ventas.js        Punto de venta y anulación
│   │   ├── inventario.js    Stock, movimientos (moverStock), mínimos
│   │   ├── dashboard.js     Indicadores del día
│   │   └── bi.js            Exportación CSV/JSON
│   └── services/
│       ├── reservas.js      Crear reserva, disponibilidad, clientes, historial
│       ├── tarifas.js       Precio por bloque de 30 min según franja; horarios cerrados
│       └── whatsapp.js      Aviso al coordinador (Meta / prueba / desactivado)
├── db/
│   ├── schema.sql           Esquema completo e idempotente (incluye migraciones y vistas BI)
│   └── init.js              Aplica el esquema, crea el admin inicial y el rol BI; datos demo
├── public/                  Frontend estático (HTML, CSS, JS, imágenes, manifest PWA)
│   └── js/tema.js           Aplica color y logo configurados en todas las páginas
├── test/api.test.js         Pruebas de integración contra PostgreSQL real
├── Dockerfile, docker-compose.yml, render.yaml
└── docs/                    Documentación
```

## 5. Modelo de datos

```mermaid
erDiagram
  SEDES ||--o{ CANCHAS : tiene
  SEDES ||--o{ USUARIOS : "asigna (operador)"
  SEDES ||--o{ INVENTARIO : "stock de"
  SEDES ||--o{ VENTAS : registra
  SEDES ||--o{ MOVIMIENTOS_INVENTARIO : registra
  CANCHAS ||--o{ RESERVAS : recibe
  CLIENTES ||--o{ RESERVAS : hace
  RESERVAS ||--o{ RESERVAS_HISTORIAL : audita
  RESERVAS ||--o{ WHATSAPP_ENVIOS : notifica
  SEDES ||--o{ TARIFAS : "define precios"
  CANCHAS ||--o{ IMAGENES : "fotos de"
  PRODUCTOS ||--o{ INVENTARIO : "existe en"
  PRODUCTOS ||--o{ VENTA_ITEMS : "se vende en"
  VENTAS ||--|{ VENTA_ITEMS : contiene
  VENTAS ||--o{ MOVIMIENTOS_INVENTARIO : genera
  USUARIOS ||--o{ VENTAS : vende
  USUARIOS ||--o{ MOVIMIENTOS_INVENTARIO : registra

  SEDES {
    int id PK
    text nombre UK
    smallint hora_apertura
    smallint hora_cierre
    text whatsapp_avisos
    bool activa
  }
  CANCHAS {
    int id PK
    int sede_id FK
    text nombre
    text tipo "F5|F8"
    numeric precio_hora
    bool activa
  }
  USUARIOS {
    int id PK
    text email UK
    text password_hash
    text rol "admin|operador"
    int sede_id FK
    bool activo
    int sesion_version
  }
  CLIENTES {
    int id PK
    text nombre
    text telefono UK
    text email
    timestamptz acepto_datos_en
  }
  RESERVAS {
    int id PK
    text codigo UK
    int cancha_id FK
    int cliente_id FK
    timestamp inicio
    timestamp fin
    text estado
    numeric precio
    bool pagado
    timestamptz pagado_en
    text metodo_pago
    text origen
  }
  TARIFAS {
    int id PK
    int sede_id FK
    text tipo "F5|F8"
    smallint_array dias "1..7"
    smallint min_inicio
    smallint min_fin
    numeric precio_hora
  }
  IMAGENES {
    int id PK
    text tipo "logo|portada|galeria|cancha"
    int cancha_id FK
    text mime
    bytea datos
  }
  CONFIGURACION {
    text clave PK
    jsonb valor
  }
  RESERVAS_HISTORIAL {
    int id PK
    int reserva_id FK
    int usuario_id FK
    text accion
    text detalle
  }
  PRODUCTOS {
    int id PK
    text sku UK
    text nombre
    text categoria
    numeric precio_venta
    numeric costo
    bool activo
  }
  INVENTARIO {
    int sede_id PK
    int producto_id PK
    int stock "≥0"
    int stock_minimo
  }
  VENTAS {
    int id PK
    int sede_id FK
    int usuario_id FK
    int reserva_id FK
    numeric total
    text metodo_pago
    bool anulada
  }
  VENTA_ITEMS {
    int id PK
    int venta_id FK
    int producto_id FK
    int cantidad
    numeric precio_unitario
    numeric costo_unitario
  }
  MOVIMIENTOS_INVENTARIO {
    int id PK
    int sede_id FK
    int producto_id FK
    text tipo
    int cantidad "con signo"
    int stock_resultante
    text motivo
  }
  WHATSAPP_ENVIOS {
    int id PK
    text telefono
    int reserva_id FK
    bool ok
    text error
  }
```

**Reglas de integridad en la base de datos** (no dependen del código):

| Regla | Mecanismo |
|---|---|
| Sin reservas que se crucen en la misma cancha | `EXCLUDE USING gist (cancha_id WITH =, tsrange(inicio, fin) WITH &&)`, excepto las canceladas o "no asistió" (extensión `btree_gist`) |
| Stock nunca negativo | `CHECK (stock >= 0)` y actualización condicional `stock + n >= 0` |
| Un operador siempre tiene sede | `CHECK (rol = 'admin' OR sede_id IS NOT NULL)` |
| Estados, tipos, métodos de pago válidos | `CHECK ... IN (...)` |
| Horarios coherentes | `CHECK (fin > inicio)`, `CHECK (hora_cierre > hora_apertura)` |

**Decisiones del modelo:**
- `inicio` y `fin` son `TIMESTAMP` **sin zona**, en hora local de la sede (configurable con `APP_TZ`). Las marcas de auditoría (`creado_en`) son `TIMESTAMPTZ`.
- El **catálogo de productos es global**; el **stock es por sede** (`inventario`). Crear un producto o una sede genera automáticamente las filas de inventario.
- Precio y costo se **copian** en la reserva y en cada ítem vendido (los reportes históricos no cambian al subir las tarifas).
- **Tarifas:** por sede y tipo de cancha, con días ISO y minutos del día (múltiplos de 30). Si un tipo tiene franjas, estas definen además el horario de atención de cada día; cada bloque de 30 min se cobra con su franja (`services/tarifas.js`). Sin franjas, aplica el horario de la sede y `canchas.precio_hora`.
- **Imágenes en la base** (`BYTEA`): sobreviven al disco efímero del PaaS y entran en los respaldos; se sirven en `/media/:id` con caché inmutable (cada imagen nueva tiene id nuevo). Se valida el tipo real por sus bytes (JPG/PNG/WEBP; SVG rechazado) y el navegador las comprime antes de subirlas.
- **Configuración** (`configuracion`, clave `contenido`) en JSONB; `public/home.json` queda como valores por defecto.
- **Cobro de reservas:** `pagado_en` y `metodo_pago` permiten cuadrar caja por día de cobro y método, junto con las ventas de productos.
- Nada operativo se borra: las ventas se **anulan** (con movimiento de devolución), los usuarios, canchas y productos se **desactivan**.

**Estados de una reserva:**

```mermaid
stateDiagram-v2
  [*] --> pendiente: cliente reserva en la web
  [*] --> confirmada: el personal la crea
  pendiente --> confirmada: coordinador confirma
  pendiente --> cancelada: cliente (≥2 h antes) o personal
  confirmada --> completada: se jugó
  confirmada --> no_asistio
  confirmada --> cancelada
  cancelada --> confirmada: reactivar (si el horario sigue libre)
  no_asistio --> confirmada: reactivar
```

## 6. Flujos principales

### 6.1 Reserva web y confirmación manual

```mermaid
sequenceDiagram
  actor C as Cliente
  participant W as Página /reservar
  participant A as API
  participant D as PostgreSQL
  participant M as WhatsApp (Meta)
  actor K as Coordinador
  C->>W: elige sede, cancha, fecha y hora
  W->>A: GET /api/public/disponibilidad
  A->>D: reservas del día
  A-->>W: bloques de 30 min libre/ocupado
  C->>W: nombre, celular, acepta política
  W->>A: POST /api/public/reservas
  A->>A: validaciones (horario, ≤60 días, ≤3 pendientes por celular, límite por IP)
  A->>D: BEGIN · upsert cliente · INSERT reserva (EXCLUDE evita cruces) · historial · COMMIT
  A-->>W: 201 {código, estado: pendiente}
  A--)M: aviso plantilla "nueva_reserva" (asíncrono, con tope diario)
  M--)K: WhatsApp con datos y enlace /app?r=CÓDIGO
  K->>A: abre el enlace → GET /api/reservas/codigo/:código
  K->>C: wa.me con mensaje de confirmación ya escrito
  K->>A: PATCH /api/reservas/:id {estado: confirmada}
  A->>D: UPDATE + historial (quién y cuándo)
```

### 6.2 Venta con descuento de inventario

```mermaid
sequenceDiagram
  actor O as Operador
  participant A as API
  participant D as PostgreSQL
  O->>A: POST /api/ventas {items, método de pago}
  A->>D: BEGIN
  A->>D: precios y costos desde productos (el cliente no envía precios)
  A->>D: INSERT venta + ítems
  loop por producto (orden fijo para evitar bloqueos)
    A->>D: UPDATE inventario SET stock = stock - n WHERE stock - n >= 0
    A->>D: INSERT movimiento (tipo venta, stock resultante)
  end
  A->>D: COMMIT (o ROLLBACK completo si falta stock → 409)
  A-->>O: 201 venta
```

## 7. Seguridad

```mermaid
flowchart LR
  R[Petición] --> H[Encabezados<br/>CSP, XFO, HSTS, no-store]
  H --> L[Límites de intentos<br/>IP y cuenta]
  L --> J{¿Ruta privada?}
  J -- no --> V[Validación de datos]
  J -- sí --> T[JWT HS256 válido] --> U[Usuario activo y<br/>sesion_version vigente en BD] --> P[Rol y sede<br/>requiereAdmin / sedeDe]
  P --> V --> Q[SQL parametrizado] --> DB[(PostgreSQL)]
```

| Capa | Control |
|---|---|
| Autenticación | bcrypt para contraseñas; JWT HS256 de 12 h que solo lleva `id` y `sesion_version`; **en cada petición** se verifica en la BD que el usuario esté activo y la versión de sesión coincida. Rol y sede se leen siempre de la BD. |
| Revocación | Desactivar, cambiar rol, sede o contraseña incrementa `sesion_version` y corta todas las sesiones al instante |
| Autorización | `requiereAdmin` para configuración y reportes; `sedeDe()` fuerza al operador a su sede en **todas** las consultas y acciones |
| Entrada | Validación estricta (tipos, rangos, longitudes, enums); consultas parametrizadas (los nombres de vistas de BI salen de una lista fija); cuerpo máx. 200 KB |
| Salida | Escape de todo texto en el frontend; CSP `script-src 'self'` (sin scripts en línea); neutralización de fórmulas en CSV |
| Abuso | Límite por IP en login y reservas; 10 fallos por cuenta; máx. 60 días y 3 pendientes por celular; tope diario de WhatsApp |
| Transporte | HTTPS (PaaS) + HSTS en producción; `trust proxy` explícito (`TRUST_PROXY`) |
| Arranque seguro | En producción no arranca sin `JWT_SECRET` fuerte ni con `ADMIN_PASSWORD` débil; sin secretos fijos por defecto |
| Datos personales | Aceptación obligatoria de la política (Ley 1581) con fecha registrada |
| BI | Usuario de BD de solo lectura limitado al esquema `bi`; API key comparada en tiempo constante |
| Auditoría | Historial por reserva, kardex de inventario con usuario, registro de envíos de WhatsApp |

Resultados de la prueba de intrusión: [AUDITORIA-SEGURIDAD.md](AUDITORIA-SEGURIDAD.md).

## 8. Multi-sede

- Toda entidad operativa lleva `sede_id`, de forma directa (inventario, ventas, movimientos) o a través de la cancha (reservas).
- El **operador** queda atado a su sede en el servidor; el **administrador** consulta una sede o todas (`sede_id` nulo).
- Abrir una sede es configuración, no despliegue: crea la sede (con su inventario automáticamente), sus canchas y su coordinador.
- Cada sede tiene su horario y su(s) número(s) de WhatsApp de aviso.

## 9. API

Todas las respuestas son JSON (salvo CSV en BI). Errores: `{"error": "mensaje"}` con el código HTTP adecuado.

| Método y ruta | Acceso | Descripción |
|---|---|---|
| `GET /api/health` | Público | Estado del servicio |
| `GET /api/public/sedes` | Público | Sedes activas con canchas y precios |
| `GET /api/public/disponibilidad?cancha_id&fecha` | Público | Bloques de 30 min libre/ocupado |
| `POST /api/public/reservas` | Público (con límites) | Crear reserva web (pendiente) y avisar al coordinador |
| `GET /api/public/reservas/:codigo?telefono=` | Público | Consultar con código + celular |
| `POST /api/public/reservas/:codigo/cancelar` | Público | Cancelar (≥ 2 h antes) |
| `POST /api/auth/login` · `GET /api/auth/me` · `POST /api/auth/password` | Empleado | Sesión y contraseña |
| `GET /api/sedes` · `POST/PUT /api/sedes` | Lectura: empleado (su sede) · escritura: admin | Sedes |
| `GET /api/canchas` · `POST/PUT /api/canchas` | Ídem | Canchas |
| `GET/POST/PUT /api/usuarios` | Admin | Personal |
| `GET /api/productos` · `POST/PUT /api/productos` | Lectura: empleado · escritura: admin | Catálogo |
| `GET /api/reservas?fecha\|desde&hasta&sede_id&estado&q` | Empleado (su sede) | Agenda y búsqueda |
| `GET /api/reservas/por-confirmar` | Empleado (su sede) | Reservas web pendientes desde hoy |
| `GET /api/reservas/codigo/:codigo` | Empleado (su sede) | Destino del enlace del WhatsApp |
| `GET /api/reservas/disponibilidad` | Empleado | Igual que la pública, con control de sede |
| `POST /api/reservas` · `PATCH /api/reservas/:id` · `GET /api/reservas/:id/historial` | Empleado (su sede) | Crear, cambiar estado/pago/notas, auditoría |
| `GET /api/inventario` · `GET/POST /api/inventario/movimientos` | Empleado (su sede) | Stock y kardex (entrada, salida, ajuste) |
| `PUT /api/inventario/minimo` | Admin | Stock mínimo por sede |
| `GET/POST /api/ventas` · `POST /api/ventas/:id/anular` | Empleado · anular: admin | Punto de venta |
| `GET /api/dashboard?fecha&sede_id` | Empleado | Indicadores del día |
| `GET /api/tarifas?sede_id` · `POST/PUT/DELETE /api/tarifas` | Lectura: empleado (su sede) · escritura: admin | Tarifas por franja (valida cruces y horario de la sede) |
| `GET /api/ventas/resumen?desde&hasta&sede_id` | Empleado (su sede) | Caja: productos + canchas, por método, reservas por cobrar y cobradas |
| `GET /api/public/contenido` | Público | Marca, textos, galería y datos legales |
| `GET /media/:id` | Público | Imagen (caché inmutable) |
| `GET/PUT /api/contenido` · `POST /api/contenido/imagenes?tipo` · `PUT/DELETE /api/contenido/imagenes/:id` | Admin | Edición de contenido e imágenes (cuerpo = archivo, máx. 3 MB) |
| `GET /api/bi` · `GET /api/bi/:dataset?format=csv&desde&hasta&sede_id` | Admin o `BI_API_KEY` | reservas, ventas, inventario, movimientos, canchas, historial |

## 10. Capa de BI

Vistas en el esquema `bi`, planas y con nombres legibles, pensadas para Power BI: `bi.reservas`, `bi.ventas_detalle` (incluye margen), `bi.inventario_actual` (incluye valor a costo), `bi.movimientos_inventario`, `bi.canchas`, `bi.reservas_historial` y `bi.ingresos` (productos y canchas cobradas en una sola tabla, con método de pago). `bi.reservas` incluye fecha y método de cobro.

Dos vías de acceso: **conexión directa** con el rol `powerbi_reader` (solo `SELECT` sobre `bi`) o **HTTP** (`/api/bi`) en CSV/JSON con API key. Las vistas aíslan a los reportes de los cambios internos de las tablas.

## 11. Despliegue

```mermaid
flowchart LR
  GH[GitHub<br/>repositorio] -->|push| R[Render<br/>Web Service Node]
  R --> RDB[(Render PostgreSQL)]
  R -->|HTTPS + dominio propio| U[Usuarios]
  subgraph Alternativa["Servidor propio"]
    DC[docker compose] --> APP[contenedor app] --> PG[(contenedor postgres<br/>solo localhost)]
  end
```

- **Render (`render.yaml`):** Blueprint que crea el servicio web y la base, genera `JWT_SECRET` y `BI_API_KEY`, y pide `ADMIN_EMAIL`, `ADMIN_PASSWORD` y las claves de WhatsApp.
- **Docker (`docker-compose.yml`):** app + PostgreSQL; exige `DB_PASSWORD`; la base solo escucha en `127.0.0.1`.
- **Migraciones:** `db/schema.sql` es idempotente (`IF NOT EXISTS`, bloques `DO`) y se aplica **en cada arranque**; no hay paso manual.
- **Zona horaria:** se fija en la conexión (`-c timezone`) y a nivel de base (`ALTER DATABASE … SET timezone`) para que Power BI vea las mismas fechas.

## 12. Calidad y pruebas

- **17 pruebas de integración** (`npm test`) contra PostgreSQL real: reservas y cruces, roles y aislamiento por sede, inventario y ventas, BI, seguridad (sesiones revocables, CSP, historial), WhatsApp (modo prueba) y regresiones de la prueba de intrusión.
- Verificación visual en celular (Playwright, iPhone emulado) durante el desarrollo.
- `npm audit` sin vulnerabilidades.

## 13. Decisiones de arquitectura (resumen)

| # | Decisión | Alternativas | Motivo |
|---|---|---|---|
| 1 | Monolito Node.js + PostgreSQL | Microservicios, Firebase | Simple de operar; integridad transaccional; SQL directo para BI |
| 2 | Frontend sin framework ni compilación | React, Vue | Cero tooling, carga rápida en celular, fácil de mantener |
| 3 | PWA en vez de apps nativas | Apps iOS/Android | Una sola base de código y sin tiendas; opción de tiendas en [PUBLICAR-EN-TIENDAS.md](PUBLICAR-EN-TIENDAS.md) |
| 4 | Multi-sede por columna `sede_id` | Una base por sede | Información centralizada y nuevas sedes sin despliegue |
| 5 | Reglas críticas en la BD (EXCLUDE, CHECK) | Solo en código | Garantizadas aun con concurrencia |
| 6 | JWT + verificación en BD por petición | Sesiones en servidor, JWT puro | Sin estado de sesión y con revocación inmediata (costo: 1 consulta por petición) |
| 7 | Confirmación manual por el coordinador vía WhatsApp | Verificación OTP al cliente | Decisión del negocio: contacto humano y control de cada reserva |
| 8 | Vistas `bi.*` | Exponer tablas | Contrato estable para reportes y permisos mínimos |
| 9 | Tarifas por sede y tipo de cancha (no por cancha) | Precio por cancha individual | Refleja cómo se cobra en la práctica y simplifica la configuración |
| 10 | Imágenes en PostgreSQL | Disco del servidor, almacenamiento S3 | Sin servicios extra ni pérdida en reinicios; volumen bajo (fotos comprimidas) |

## 14. Límites conocidos y evolución

| Tema | Situación actual | Evolución sugerida |
|---|---|---|
| Escala | Una instancia; límites de intentos en memoria | Varias instancias → límites en Redis o PostgreSQL |
| Sesión en el navegador | Token en localStorage (mitigado con CSP) | Cookie `HttpOnly` + protección CSRF |
| "Salir" | Cierra la sesión del dispositivo; el token vence a las 12 h | Lista de revocación o rotación de tokens |
| Pagos | No hay pagos en línea | Pasarela (Wompi, Mercado Pago) con abono al reservar |
| Notificaciones | WhatsApp (Meta, costo por mensaje) | Push nativas (PWA o app con Capacitor) |
| Sin conexión | Requiere internet | Service worker con caché y página offline |
| Borrado de datos personales | Manual en la BD | Función de anonimización en el panel |
| Cuentas de clientes | No existen (código + celular) | Historial y favoritos si el negocio lo requiere |
| Festivos | Se cobran como su día de la semana | Calendario de festivos con su propia tarifa |
| Imágenes | En la base (hasta 3 MB c/u, comprimidas) | Almacenamiento de objetos (S3/R2) si el volumen crece mucho |
