# Cómo publicar en Google Play y en la App Store

> Reglas consultadas el 30 de noviembre de 2026. Las tiendas cambian sus requisitos con frecuencia: confirma cada punto en las páginas oficiales enlazadas antes de enviar.

## 0. Primero, la decisión importante

Canchas Control es una **aplicación web instalable (PWA)**. Eso significa que **hoy ya se puede instalar en cualquier celular sin pasar por ninguna tienda**: en el navegador se abre la página y se elige *"Agregar a pantalla de inicio"* (iPhone: Safari → Compartir; Android: Chrome → menú ⋮). Queda con su ícono, como una app.

| Opción | Costo | Tiempo | Riesgo de rechazo | Recomendación |
|---|---|---|---|---|
| **PWA (instalar desde el navegador)** | $0 | Inmediato | Ninguno | **Empleados**: úsenla así desde ya |
| **Google Play** (envoltorio TWA) | USD 25 una sola vez | 1–4 semanas | Bajo | **Clientes**: buena opción |
| **App Store** (Apple) | USD 99 al año | 3–8 semanas | **Alto** si es solo la web empaquetada | Solo agregando funciones nativas |

**Estrategia sugerida:**
1. **Ya:** empleados y coordinadores instalan el panel como PWA. Clientes reservan desde el enlace en Instagram, WhatsApp Business y Google Maps.
2. **Fase 2:** publicar la app de **clientes** en Google Play.
3. **Fase 3 (opcional):** App Store, con una versión que aporte funciones nativas (ver sección 3).

El panel de empleados **no conviene** publicarlo en las tiendas abiertas: es de uso interno. Apple ofrece para eso la distribución *no listada* o *apps personalizadas* por Apple Business Manager.

---

## 1. Lo que hay que preparar en la plataforma (lo hago yo)

Antes de cualquier tienda faltan estos ajustes técnicos:

- [ ] Íconos **PNG** de 192×192 y 512×512, y versión *maskable* (hoy solo hay SVG).
- [ ] **Service worker** con página "sin conexión" (requisito para que la PWA sea instalable de forma confiable y para empaquetarla).
- [ ] Ruta `/.well-known/assetlinks.json` (Android) para vincular el dominio con la app, configurable por variables de entorno.
- [ ] Dominio propio con HTTPS (ej. `reservas.tucancha.com`) — la app queda atada a ese dominio.
- [ ] Datos legales reales en la política de privacidad (`public/home.json` → `responsable_datos`) y canal para **solicitar borrado de datos**.

## 2. Google Play (Android)

### 2.1 Cuenta de desarrollador
- Regístrate en [Play Console](https://play.google.com/console). Pago único de **USD 25**.
- **Recomendado: cuenta de organización** (a nombre de tu empresa). Requiere un número **D-U-N-S** (gratuito, puede tardar varias semanas en salir).
- Con una **cuenta personal creada después del 13 de noviembre de 2023**, Google exige una **prueba cerrada con mínimo 12 personas durante 14 días seguidos** antes de dejarte publicar ([requisito oficial](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)). Tus empleados y algunos clientes frecuentes pueden ser esos 12.

### 2.2 Crear el paquete Android
Se usa una **Trusted Web Activity (TWA)**: una app Android que abre tu web a pantalla completa, sin barra del navegador.
1. Entra a [PWABuilder](https://www.pwabuilder.com), escribe la dirección de tu sitio y elige **Android → Generate**.
2. Descarga el paquete: incluye el archivo **.aab** (para subir a Play) y el archivo **assetlinks.json**.
3. Guarda en un lugar seguro la **llave de firma** (*signing key*). Si se pierde, no podrás actualizar la app.
4. Pon los valores de `assetlinks.json` en el servidor (punto de la sección 1) para que la app abra sin barra de dirección.

**Nivel de API:** desde el 31 de agosto de 2026 las apps nuevas deben apuntar a **Android 16 (API 36)** o superior ([requisito oficial](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en), [detalle](https://developer.android.com/google/play/requirements/target-sdk)). Al generar el paquete, confirma que use ese nivel.

### 2.3 Ficha en la tienda
| Elemento | Especificación |
|---|---|
| Nombre | Hasta 30 caracteres, ej. "Mi Cancha – Reservas" |
| Descripción corta | Hasta 80 caracteres |
| Descripción completa | Hasta 4.000 caracteres |
| Ícono | PNG 512×512 |
| Gráfico de portada | 1024×500 |
| Capturas | Mínimo 2 de celular (reserva, horarios, confirmación) |
| Política de privacidad | `https://tu-dominio/privacidad` |
| Categoría | Deportes |

### 2.4 Formularios obligatorios en Play Console
- **Seguridad de los datos** (*Data safety*): declara que recoges **nombre, teléfono y email (opcional)** para **funcionalidad de la app** (gestionar reservas). Datos **cifrados en tránsito**, **no se comparten** con terceros para publicidad, y el usuario puede **pedir el borrado** escribiendo al correo de la política.
- **Clasificación de contenido:** cuestionario IARC (sin violencia ni apuestas → apto para todos).
- **Público objetivo:** elige 13+ o 18+. No la marques "para niños": eso activa la política de Familias, mucho más exigente.
- **Acceso a la app:** si la app pide login en alguna parte, entrega un usuario de prueba para el revisor.
- **Anuncios:** "No contiene anuncios".

### 2.5 Publicación
Prueba interna → prueba cerrada (los 12 testers × 14 días si es cuenta personal) → solicitud de acceso a producción → revisión (horas a días) → publicada.

## 3. App Store (iPhone)

### 3.1 El problema principal: la guía 4.2
Apple rechaza con frecuencia las apps que **solo muestran una página web** dentro de una app ("funcionalidad mínima", guía 4.2): si lo mismo se puede hacer en Safari, la rechazan ([experiencias en el foro de Apple](https://developer.apple.com/forums/thread/812889), [guía de MobiLoud](https://www.mobiloud.com/blog/app-store-review-guidelines-webview-wrapper)). Ni siquiera una sola función nativa suele bastar. Hay que aportar valor real de app.

**Funciones nativas que tendrían sentido y además mejoran el negocio:**
- **Notificaciones push** al coordinador por cada reserva nueva: llegan gratis y podrían reemplazar el costo de WhatsApp.
- Notificaciones al cliente con un **recordatorio** antes del partido.
- **Agregar el partido al calendario** del teléfono.
- **"Sede más cercana"** con la ubicación y apertura directa en Mapas.
- **Compartir la reserva** con los compañeros de equipo (hoja nativa de compartir).
- **Ingreso con Face ID** para empleados.

### 3.2 Requisitos
- **Apple Developer Program:** USD 99 al año. Recomendado como organización (también pide D-U-N-S).
- **Una Mac con Xcode actualizado**, o un servicio de compilación en la nube (Codemagic, Ionic Appflow, Expo EAS).
- Construir la app con **Capacitor**: reutiliza la web actual y agrega los plugins nativos de la lista anterior.
- **Etiquetas de privacidad** (*App Privacy*) en App Store Connect: los mismos datos declarados en Google.
- **Política de privacidad** con URL pública.
- **Cuenta de demostración** para el revisor y notas explicando el flujo.
- **Borrado de cuenta:** Apple exige poder borrar la cuenta *si la app permite crearla*. Los clientes no crean cuenta y a los empleados los crea el admin; explícalo en las notas de revisión y ofrece el borrado de datos por correo.
- **Capturas:** iPhone de 6,9" (y iPad si la app lo soporta).
- **Pagos:** reservar una cancha es un servicio físico, así que **no** aplica la comisión de compras dentro de la app. Si algún día se cobra en línea, se puede usar una pasarela propia (Wompi, Mercado Pago…).

### 3.3 Publicación
App Store Connect → nueva app → TestFlight (pruebas internas) → enviar a revisión (normalmente 1–3 días) → ante un rechazo, responder o corregir y reenviar (también se puede apelar a la App Review Board).

## 4. Costos y tiempos aproximados

| Concepto | Google Play | App Store |
|---|---|---|
| Cuenta | USD 25 (una vez) | USD 99 / año |
| D-U-N-S (cuenta de organización) | Gratis, varias semanas | Gratis, varias semanas |
| Desarrollo adicional | Bajo (sección 1 + empaquetado) | Medio (Capacitor + funciones nativas) |
| Equipo | Cualquier computador | Mac o compilación en la nube |
| Tiempo hasta publicar | 1–4 semanas (con los 14 días de prueba) | 3–8 semanas |

## 5. Lista de verificación final

- [ ] Dominio propio con HTTPS funcionando
- [ ] Política de privacidad con datos legales reales y correo para borrar datos
- [ ] Íconos PNG, service worker y `assetlinks.json` (sección 1)
- [ ] Capturas de pantalla y textos de la ficha
- [ ] Usuario de prueba para los revisores (sede y datos de demostración, **nunca** datos reales)
- [ ] Cuentas de desarrollador creadas (idealmente de organización)
- [ ] Llave de firma de Android guardada en un lugar seguro, con copia
