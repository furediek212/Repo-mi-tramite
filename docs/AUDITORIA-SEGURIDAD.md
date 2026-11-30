# Auditoría de seguridad (prueba de intrusión) — Canchas Control

**Fecha:** 30 de noviembre de 2026 · **Versión revisada:** commit `9021d69` · **Correcciones:** commit `8726eb0`
**Tipo:** caja gris (con acceso al código y a una copia local con datos de prueba).
**Alcance:** API, panel de empleados, páginas públicas, base de datos y configuración de despliegue.
**Fuera de alcance:** infraestructura de Render y Meta, ataques de denegación de servicio volumétricos, ingeniería social, dispositivos de los empleados.

## Resumen

Se lanzaron **51 ataques automatizados** más pruebas manuales en navegador. Resultado: **7 hallazgos** (2 altos, 3 medios, 2 bajos), **todos corregidos** y cubiertos por pruebas automáticas (17 pruebas en verde). No se encontraron inyección SQL, XSS, acceso a otras sedes (IDOR), escalamiento de privilegios ni fuga de archivos.

## Hallazgos

| # | Severidad | Hallazgo | Ataque realizado | Estado |
|---|---|---|---|---|
| A1 | **Alta** | Contraseña de admin por defecto (`admin1234`) si no se definía `ADMIN_PASSWORD` fuera de producción | Login con `admin@canchas.local / admin1234` → **entró** | ✅ Corregido: se genera una clave aleatoria y se muestra una sola vez; datos demo prohibidos en producción |
| A2 | **Alta** | Secreto de sesión fijo conocido (`dev-secret-cambiar`) si se arrancaba sin `NODE_ENV=production` | Token de administrador fabricado con ese secreto → **acceso total** | ✅ Corregido: sin `JWT_SECRET` se usa un secreto aleatorio por proceso |
| F2 | Media | Evasión del límite de intentos falsificando la cabecera `X-Forwarded-For` (instalaciones sin proxy, p. ej. Docker directo) | 10/10 intentos de login pasaron cambiando la IP falsa | ✅ Corregido: `TRUST_PROXY` configurable (automático en Render) + límite de 10 fallos **por cuenta** |
| D2 | Media | Inyección de fórmulas en los CSV para Excel | Reserva pública con nombre `=HYPERLINK(...)` → celda ejecutable al abrir en Excel | ✅ Corregido: textos que empiezan por `= + - @` se neutralizan |
| E1/E2 | Media | Acaparamiento de la agenda / abuso de costos de WhatsApp | Reserva a 5 años; un mismo celular apartó 6/6 horarios | ✅ Corregido: máx. 60 días a futuro, máx. 3 pendientes por celular, tope de 300 avisos de WhatsApp / 24 h |
| E3 | Baja | Error 500 con números gigantes | Venta de 99.999.999.999 unidades → error interno | ✅ Corregido: topes en cantidades y precios |
| — | Baja | (Verificación) Contraseña de 100 KB para saturar bcrypt | Respuesta 401 en 0,07 s: sin impacto | ✅ Sin riesgo |

## Controles que resistieron los ataques

| Área | Ataques | Resultado |
|---|---|---|
| Sesiones | Token con `alg=none`, token de operador modificado a `rol=admin`, token forjado | Rechazados (401) |
| Permisos | 7 acciones de admin con usuario operador | Rechazadas (403) |
| Aislamiento de sedes (IDOR) | Operador Norte leyendo/modificando reservas, inventario, ventas y canchas de Sede Sur | Rechazado (403) |
| Inyección SQL | En búsqueda, login, filtros de BI y nombre de dataset | Sin efecto |
| XSS almacenado | Reserva pública con `<img onerror>` y `<script>` mostrada en el panel | Se muestra como texto; además la CSP bloquearía la ejecución |
| Lógica de negocio | Precio y total enviados por el cliente, duración 0,01 h, cantidad negativa, stock negativo | Ignorados o rechazados: el servidor calcula todo |
| Fugas | `/.env`, `/package.json`, `/.git/config`, código fuente, recorrido de rutas (`../`) | 404 |
| Errores | JSON malformado | Mensaje genérico, sin trazas |
| Enumeración | Login con email inexistente vs clave errada | Mismo mensaje y tiempo similar |
| Navegador | CSP, X-Frame-Options, CORS desde otro dominio, X-Powered-By | Correctos |
| Dependencias | `npm audit` | 0 vulnerabilidades |

## Riesgos residuales y recomendaciones

1. **Sesión guardada en el navegador** (localStorage). Mitigado con CSP estricta y escape de todo el contenido. Mejora futura: cookie `HttpOnly`.
2. **"Salir" no invalida la sesión en el servidor** (vence a las 12 h). Para cortar el acceso de inmediato: desactivar al usuario o cambiar su contraseña.
3. **Un cliente puede reservar con el número de otra persona.** El coordinador confirma manualmente por WhatsApp/llamada, lo que neutraliza el riesgo; no confirmar reservas sin contacto.
4. **Docker:** la app se conecta a PostgreSQL con el usuario dueño de la base. Para mayor aislamiento, crear un usuario sin permisos de superusuario para la app.
5. **Sin doble factor (2FA) para administradores.** Recomendado si el número de admins crece.
6. **Operación:** respaldos diarios cifrados y probados; actualizar dependencias mensualmente (`npm audit`); revisar `whatsapp_envios` y el historial de reservas ante comportamientos raros; usar contraseñas únicas por empleado.
7. **Repetir esta prueba** tras cambios grandes o cada 6 meses; antes de manejar pagos en línea, contratar una auditoría externa.

## Cómo repetir las pruebas

```bash
npm test
```

Las pruebas `pentest:` y `seguridad:` de `test/api.test.js` reproducen los ataques de este informe y fallan si alguna corrección se pierde.
