// Panel de empleados: admin y operador.
let sesion = { token: null, usuario: null };
const ui = { vista: 'inicio', sedeId: null, sedes: [], fecha: null };
const esAdmin = () => sesion.usuario?.rol === 'admin';
const hoyLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

try { sesion = JSON.parse(localStorage.getItem('sesion')) || sesion; } catch { /* sin almacenamiento */ }
const guardarSesion = () => { try { localStorage.setItem('sesion', JSON.stringify(sesion)); } catch { /* */ } };

// ---------------- Modal genérico ----------------
function abrirModal(html) { $('#modalCuerpo').innerHTML = html; $('#modal').classList.remove('oculto'); }
function cerrarModal() { $('#modal').classList.add('oculto'); $('#modalCuerpo').innerHTML = ''; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') cerrarModal(); });

/**
 * Formulario en modal. campos: [{k, label, type, opts:[[valor,texto]], req, min, step, ayuda}]
 * onGuardar(valores) -> promesa; si lanza error se muestra y el modal sigue abierto.
 */
function formModal(titulo, campos, valores = {}, onGuardar, textoBoton = 'Guardar') {
  const input = (c) => {
    const v = valores[c.k] ?? c.def ?? '';
    const id = 'f_' + c.k;
    if (c.type === 'select') return `<select id="${id}">${c.opts.map(([o, t]) => `<option value="${esc(o)}" ${String(o) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    if (c.type === 'checkbox') return `<input type="checkbox" id="${id}" style="width:auto" ${v === true || v === '' && c.def !== false ? 'checked' : ''}>`;
    if (c.type === 'textarea') return `<textarea id="${id}" rows="2">${esc(v)}</textarea>`;
    return `<input id="${id}" type="${c.type || 'text'}" value="${esc(v)}" ${c.req ? 'required' : ''} ${c.min !== undefined ? `min="${c.min}"` : ''} ${c.step ? `step="${c.step}"` : ''}>`;
  };
  abrirModal(`<h2>${esc(titulo)}</h2><form id="fModal">
    ${campos.map((c) => `<div style="margin-bottom:10px"><label for="f_${c.k}">${esc(c.label)}</label>${input(c)}${c.ayuda ? `<small class="suave">${esc(c.ayuda)}</small>` : ''}</div>`).join('')}
    <div id="fMsg"></div>
    <div class="acciones"><button type="button" class="sec" id="fCancelar">Cancelar</button><button>${esc(textoBoton)}</button></div></form>`);
  $('#fCancelar').onclick = cerrarModal;
  $('#fModal').onsubmit = async (e) => {
    e.preventDefault();
    const out = {};
    for (const c of campos) {
      const el = $('#f_' + c.k);
      out[c.k] = c.type === 'checkbox' ? el.checked : c.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value.trim();
    }
    const btn = e.submitter; if (btn) btn.disabled = true;
    try { await onGuardar(out); cerrarModal(); render(); } catch (err) { aviso($('#fMsg'), err.message); if (btn) btn.disabled = false; }
  };
}

// ---------------- Sesión ----------------
async function iniciar() {
  if (!sesion.token) return mostrarLogin();
  try { sesion.usuario = await api('/api/auth/me'); guardarSesion(); } catch { return mostrarLogin(); }
  $('#vistaLogin').classList.add('oculto'); $('#vistaApp').classList.remove('oculto');
  $('#usuarioInfo').textContent = `${sesion.usuario.nombre} · ${esAdmin() ? 'Admin' : 'Operador'}`;
  document.querySelectorAll('.solo-admin').forEach((el) => el.classList.toggle('oculto', !esAdmin()));
  ui.sedes = await api('/api/sedes');
  ui.fecha = hoyLocal();
  ui.rango = { desde: ui.fecha, hasta: ui.fecha };
  const sel = $('#selSede');
  sel.innerHTML = (esAdmin() ? '<option value="">Todas las sedes</option>' : '') + ui.sedes.map((s) => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('');
  sel.disabled = !esAdmin();
  ui.sedeId = esAdmin() ? null : sesion.usuario.sede_id;
  if (ui.sedeId) sel.value = ui.sedeId;
  const codigoEnlace = new URLSearchParams(location.search).get('r');
  if (codigoEnlace) {
    history.replaceState(null, '', '/app#reservas');
    try {
      const r = await api(`/api/reservas/codigo/${encodeURIComponent(codigoEnlace)}`);
      ui.fecha = r.inicio.slice(0, 10);
      if (esAdmin()) { ui.sedeId = r.sede_id; sel.value = r.sede_id; }
      ir('reservas');
      detalleReserva(r);
      return;
    } catch (err) { alert(err.message); }
  }
  ir(location.hash.slice(1) || 'inicio');
}
function mostrarLogin() { $('#vistaApp').classList.add('oculto'); $('#vistaLogin').classList.remove('oculto'); }

$('#formLogin').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const r = await api('/api/auth/login', { method: 'POST', body: { email: $('#lEmail').value, password: $('#lPass').value }, token: '' });
    sesion = { token: r.token, usuario: r.usuario }; guardarSesion(); iniciar();
  } catch (err) { aviso($('#lMsg'), err.message); }
};
$('#btnSalir').onclick = () => { sesion = { token: null, usuario: null }; guardarSesion(); location.hash = ''; mostrarLogin(); };
$('#btnPass').onclick = () => formModal('Cambiar contraseña', [
  { k: 'actual', label: 'Contraseña actual', type: 'password', req: true },
  { k: 'nueva', label: 'Nueva contraseña (mín. 8)', type: 'password', req: true },
], {}, (v) => api('/api/auth/password', { method: 'POST', body: v }).then((r) => {
  sesion.token = r.token; guardarSesion(); // las demás sesiones de este usuario quedan cerradas
  alert('Contraseña actualizada. Se cerró la sesión en tus otros dispositivos.');
}));
$('#selSede').onchange = (e) => { ui.sedeId = e.target.value ? Number(e.target.value) : null; render(); };
$('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.mas) menuMas(); else ir(b.dataset.v); };
function menuMas() {
  const op = [];
  if (esAdmin()) op.push(['catalogo', '🏷️ Productos'], ['config', '🏟️ Sedes, tarifas y usuarios'], ['contenido', '🎨 Contenido (logo, color, fotos)'], ['bi', '📊 Reportes / Power BI']);
  abrirModal(`<h2>${esc(sesion.usuario.nombre)}</h2><p class="suave">${esAdmin() ? 'Administrador' : 'Operador · ' + esc(sesion.usuario.sede || '')}</p>
    <div style="display:flex;flex-direction:column;gap:8px">
      ${op.map(([v, t]) => `<button class="sec" data-ir="${v}" style="justify-content:flex-start">${t}</button>`).join('')}
      <button class="sec" id="mPass" style="justify-content:flex-start">🔑 Cambiar contraseña</button>
      <button class="sec" id="mSalir" style="justify-content:flex-start;color:var(--rojo)">↩ Salir</button>
    </div><div class="acciones"><button class="sec" id="mCerrar">Cerrar</button></div>`);
  $('#mCerrar').onclick = cerrarModal;
  $('#modalCuerpo').querySelectorAll('[data-ir]').forEach((b) => { b.onclick = () => { cerrarModal(); ir(b.dataset.ir); }; });
  $('#mPass').onclick = () => $('#btnPass').click();
  $('#mSalir').onclick = () => { cerrarModal(); $('#btnSalir').click(); };
}

function ir(v) {
  if (!VISTAS[v] || (['catalogo', 'config', 'bi', 'contenido'].includes(v) && !esAdmin())) v = 'inicio';
  ui.vista = v; location.hash = v;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('activo', b.dataset.v === v || (!!b.dataset.mas && ['catalogo', 'config', 'bi', 'contenido'].includes(v))));
  render();
}
async function render() {
  const cont = $('#vista');
  try { await VISTAS[ui.vista](cont); prepararTablas(cont); } catch (err) {
    if (err.status === 401) return mostrarLogin();
    cont.innerHTML = `<div class="aviso error">${esc(err.message)}</div>`;
  }
}
const esMovil = () => window.matchMedia('(max-width: 700px)').matches;
/** En celular las tablas se muestran como tarjetas: cada celda toma su título de la cabecera. */
function prepararTablas(cont) {
  cont.querySelectorAll('.tabla-scroll table:not(.no-resp)').forEach((t) => {
    t.classList.add('resp');
    const cab = [...(t.rows[0]?.cells || [])].map((c) => (c.tagName === 'TH' ? c.textContent.trim() : ''));
    [...t.rows].forEach((tr) => { [...tr.cells].forEach((td, i) => { if (td.tagName === 'TD' && !td.hasAttribute('data-label')) td.dataset.label = td.colSpan > 1 ? '' : (cab[i] || ''); }); });
  });
}
// Al girar el celular o cambiar de tamaño cruzando el límite, la agenda se redibuja (1 cancha ↔ todas).
window.matchMedia('(max-width: 700px)').addEventListener('change', () => { if (sesion.token && ui.vista === 'reservas') render(); });
const qsSede = () => (ui.sedeId ? `sede_id=${ui.sedeId}` : '');
const nombreSede = (id) => ui.sedes.find((s) => s.id === id)?.nombre || '';
const opcionesSedes = () => ui.sedes.map((s) => [s.id, s.nombre]);
function selectorFecha(id = 'selFecha') {
  return `<div style="flex:0 1 auto"><label for="${id}">Fecha</label><div style="display:flex;gap:4px">
    <button class="sec chico" data-dia="-1">◀</button><input type="date" id="${id}" value="${ui.fecha}" style="width:auto">
    <button class="sec chico" data-dia="1">▶</button><button class="sec chico" data-dia="0">Hoy</button></div></div>`;
}
// ---------- Rango de fechas (Inicio y Ventas) ----------
const ATAJOS_RANGO = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['mes', 'Este mes'], ['mesant', 'Mes anterior']];
function rangoDeAtajo(k) {
  const h = hoyLocal(); const inicioMes = h.slice(0, 8) + '01';
  switch (k) {
    case 'hoy': return { desde: h, hasta: h };
    case 'ayer': { const a = sumarDias(h, -1); return { desde: a, hasta: a }; }
    case '7': return { desde: sumarDias(h, -6), hasta: h };
    case '30': return { desde: sumarDias(h, -29), hasta: h };
    case 'mes': return { desde: inicioMes, hasta: h };
    case 'mesant': { const fin = sumarDias(inicioMes, -1); return { desde: fin.slice(0, 8) + '01', hasta: fin }; }
    default: return ui.rango;
  }
}
const fechaCorta = (f) => new Date(f + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: f.slice(0, 4) === hoyLocal().slice(0, 4) ? undefined : 'numeric' });
const unDia = () => ui.rango.desde === ui.rango.hasta;
const textoRango = () => (unDia() ? fechaLarga(ui.rango.desde) : `${fechaCorta(ui.rango.desde)} al ${fechaCorta(ui.rango.hasta)}`);
const qsRango = () => `desde=${ui.rango.desde}&hasta=${ui.rango.hasta}`;
function selectorRango() {
  const activo = ATAJOS_RANGO.find(([k]) => { const r = rangoDeAtajo(k); return r.desde === ui.rango.desde && r.hasta === ui.rango.hasta; })?.[0];
  return `<div class="tarjeta rango">
    <div class="rango-fechas">
      <div><label for="rDesde">Desde</label><input type="date" id="rDesde" value="${ui.rango.desde}"></div>
      <div><label for="rHasta">Hasta</label><input type="date" id="rHasta" value="${ui.rango.hasta}"></div>
    </div>
    <div class="opciones rango-atajos">${ATAJOS_RANGO.map(([k, t]) => `<button class="opcion chico ${k === activo ? 'sel' : ''}" data-rango="${k}">${t}</button>`).join('')}</div>
  </div>`;
}
function enlazarRango(cont) {
  const aplicar = (r) => {
    if (r.hasta < r.desde) r = { desde: r.hasta, hasta: r.desde };
    ui.rango = r; render();
  };
  cont.querySelector('#rDesde').onchange = (e) => { if (e.target.value) aplicar({ desde: e.target.value, hasta: ui.rango.hasta }); };
  cont.querySelector('#rHasta').onchange = (e) => { if (e.target.value) aplicar({ desde: ui.rango.desde, hasta: e.target.value }); };
  cont.querySelectorAll('[data-rango]').forEach((b) => { b.onclick = () => aplicar(rangoDeAtajo(b.dataset.rango)); });
}

function enlazarFecha(cont) {
  cont.querySelector('#selFecha').onchange = (e) => { ui.fecha = e.target.value || hoyLocal(); render(); };
  cont.querySelectorAll('[data-dia]').forEach((b) => { b.onclick = () => { const n = Number(b.dataset.dia); ui.fecha = n ? sumarDias(ui.fecha, n) : hoyLocal(); render(); }; });
}

// ---------- WhatsApp / llamada al cliente desde el celular del coordinador ----------
function telInternacional(tel) {
  const d = String(tel || '').replace(/\D/g, '');
  const pais = sesion.usuario?.whatsapp_pais || '57';
  return String(tel).trim().startsWith('+') || d.length !== 10 ? d : pais + d;
}
/** Enlace de WhatsApp con el mensaje de confirmación ya escrito (el coordinador solo toca "enviar"). */
function waConfirmar(r) {
  const nombre = String(r.cliente || '').split(' ')[0];
  const txt = `Hola ${nombre}, te escribimos de ${r.sede} ⚽. Te confirmamos tu reserva: ${r.cancha} (${r.tipo_cancha === 'F5' ? 'Fútbol 5' : 'Fútbol 8'}), `
    + `${fechaLarga(r.inicio)} de ${hora(r.inicio)} a ${hora(r.fin)}. Valor: ${dinero(r.precio)}. Código: ${r.codigo}. ¡Te esperamos!`;
  return `https://wa.me/${telInternacional(r.cliente_telefono)}?text=${encodeURIComponent(txt)}`;
}

// ================= VISTAS =================
const VISTAS = {};

// ---------- Inicio ----------
VISTAS.inicio = async (cont) => {
  const [d, porConfirmar] = await Promise.all([api(`/api/dashboard?${qsRango()}&${qsSede()}`), api(`/api/reservas/por-confirmar?${qsSede()}`)]);
  cont.innerHTML = `${tarjetaPorConfirmar(porConfirmar)}
    ${selectorRango()}
    <h3 class="titulo-rango">📊 Resumen · ${textoRango()}</h3>
    <div class="kpis">
      <div class="kpi"><div class="t">Reservas activas</div><div class="v">${d.reservas.activas}</div></div>
      <div class="kpi"><div class="t">Pendientes por confirmar</div><div class="v">${d.reservas.pendientes}</div></div>
      <div class="kpi"><div class="t">Horas reservadas</div><div class="v">${Number(d.reservas.horas_reservadas).toLocaleString('es-CO')}</div></div>
      <div class="kpi"><div class="t">Ingreso canchas</div><div class="v">${dinero(d.reservas.ingreso_canchas)}</div></div>
      <div class="kpi"><div class="t">Ventas productos (${d.ventas.ventas})</div><div class="v">${dinero(d.ventas.total)}</div></div>
    </div>
    <div class="fila" style="align-items:start">
      <div class="tarjeta"><h3>Por sede</h3><table><tr><th>Sede</th><th class="num">Reservas</th><th class="num">Canchas</th><th class="num">Productos</th></tr>
        ${d.por_sede.map((s) => `<tr><td>${esc(s.nombre)}</td><td class="num">${s.reservas}</td><td class="num">${dinero(s.ingreso_canchas)}</td><td class="num">${dinero(s.ventas)}</td></tr>`).join('')}</table></div>
      <div class="tarjeta"><h3>Más vendidos</h3>${d.top_productos.length ? `<table>${d.top_productos.map((p) => `<tr><td>${esc(p.nombre)}</td><td class="num">${p.unidades} u.</td><td class="num">${dinero(p.total)}</td></tr>`).join('')}</table>` : `<p class="suave">Sin ventas ${unDia() ? 'este día' : 'en este periodo'}.</p>`}</div>
      <div class="tarjeta"><h3>⚠️ Stock bajo el mínimo</h3>${d.bajo_minimo.length ? `<table>${d.bajo_minimo.map((p) => `<tr><td>${esc(p.nombre)}<br><small class="suave">${esc(p.sede)}</small></td><td class="num"><b>${p.stock}</b> / mín ${p.stock_minimo}</td></tr>`).join('')}</table>` : '<p class="suave">Todo en orden.</p>'}</div>
    </div>`;
  enlazarRango(cont);
  enlazarPorConfirmar(cont, porConfirmar);
};

function tarjetaPorConfirmar(lista) {
  if (!lista.length) return '<div class="aviso ok">✅ No hay reservas web pendientes por confirmar.</div>';
  return `<div class="tarjeta" style="border:2px solid var(--ambar)"><h3>📲 Por confirmar (${lista.length})</h3>
    <p class="suave" style="margin-top:-6px">Escríbele al cliente, y cuando responda toca <b>Confirmar</b>.</p>
    ${lista.map((r) => `<div class="pc-item" style="border-top:1px solid var(--borde);padding:10px 0">
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div><b>${esc(r.cliente)}</b> · <a href="tel:${esc(r.cliente_telefono)}">${esc(r.cliente_telefono)}</a><br>
          <span class="suave">${ui.sedeId ? '' : esc(r.sede) + ' · '}${esc(r.cancha)} (${r.tipo_cancha}) · ${fechaLarga(r.inicio)} · <b>${hora(r.inicio)}–${hora(r.fin)}</b> · ${dinero(r.precio)}</span></div>
      </div>
      <div class="opciones" style="margin-top:8px">
        <a class="btn" style="background:#25d366" target="_blank" rel="noopener" href="${esc(waConfirmar(r))}">💬 WhatsApp</a>
        <a class="btn sec" href="tel:${esc(r.cliente_telefono)}" style="background:#fff;color:var(--texto);border-color:#cbd5e1">📞 Llamar</a>
        <button data-pc-ok="${r.id}">✅ Confirmar</button>
        <button class="sec" data-pc-ver="${r.id}">Ver</button>
      </div></div>`).join('')}</div>`;
}
function enlazarPorConfirmar(cont, lista) {
  cont.querySelectorAll('[data-pc-ok]').forEach((b) => { b.onclick = async () => {
    b.disabled = true;
    try { await api(`/api/reservas/${b.dataset.pcOk}`, { method: 'PATCH', body: { estado: 'confirmada' } }); render(); }
    catch (err) { alert(err.message); b.disabled = false; }
  }; });
  cont.querySelectorAll('[data-pc-ver]').forEach((b) => { b.onclick = () => detalleReserva(lista.find((r) => r.id === Number(b.dataset.pcVer))); });
}

// ---------- Reservas ----------
VISTAS.reservas = async (cont) => {
  const sedeGrilla = ui.sedeId || ui.sedes[0]?.id;
  const sede = ui.sedes.find((s) => s.id === sedeGrilla);
  if (!sede) { cont.innerHTML = '<p class="aviso info">Crea primero una sede en "Sedes y usuarios".</p>'; return; }
  const [canchas, reservas, franjas] = await Promise.all([
    api(`/api/canchas?sede_id=${sedeGrilla}`),
    api(`/api/reservas?fecha=${ui.fecha}&sede_id=${sedeGrilla}`),
    api(`/api/tarifas?sede_id=${sedeGrilla}`),
  ]);
  // Fuera de las franjas definidas para el tipo de cancha ese día, la cancha no se atiende (celda gris)
  const dia = diaIso(ui.fecha);
  const cerrada = (c, m) => {
    const fs = franjas.filter((f) => f.tipo === c.tipo);
    return fs.length > 0 && !fs.some((f) => f.dias.includes(dia) && aMinutos(f.desde) <= m && m < (f.hasta === '24:00' ? 1440 : aMinutos(f.hasta)));
  };
  const precioEn = (c, m) => {
    const f = franjas.find((x) => x.tipo === c.tipo && x.dias.includes(dia) && aMinutos(x.desde) <= m && m < (x.hasta === '24:00' ? 1440 : aMinutos(x.hasta)));
    return f ? f.precio_hora : c.precio_hora;
  };
  const todas = canchas.filter((c) => c.activa);
  if (!todas.find((c) => c.id === ui.canchaMovil)) ui.canchaMovil = todas[0]?.id;
  const activas = esMovil() ? todas.filter((c) => c.id === ui.canchaMovil) : todas;
  const vivas = reservas.filter((r) => !['cancelada', 'no_asistio'].includes(r.estado));
  const filas = [];
  for (let m = sede.hora_apertura * 60; m < sede.hora_cierre * 60; m += 30) {
    const h = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const celdas = activas.map((c) => {
      const r = vivas.find((x) => x.cancha_id === c.id && hora(x.inicio) <= h && (x.fin.slice(0, 10) > ui.fecha || hora(x.fin) > h));
      if (r) {
        const aMin = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
        const ini = Math.max(r.inicio.slice(0, 10) < ui.fecha ? 0 : aMin(hora(r.inicio)), sede.hora_apertura * 60);
        if (ini !== m) return ''; // celda cubierta por el rowspan de la reserva
        const fin = Math.min(r.fin.slice(0, 10) > ui.fecha ? 1440 : aMin(hora(r.fin)), sede.hora_cierre * 60);
        const n = Math.max(1, Math.ceil((fin - m) / 30));
        return `<td class="celda" rowspan="${n}" data-r="${r.id}"><div class="bloque e-${r.estado}">${hora(r.inicio)}–${hora(r.fin)} ${esc(r.cliente)}${r.pagado ? ' 💵' : ''}</div></td>`;
      }
      if (cerrada(c, m)) return '<td class="celda cerrada" title="Fuera de las franjas de atención"></td>';
      return `<td class="celda" data-c="${c.id}" data-h="${h}" title="Nueva reserva ${h} · ${dinero(precioEn(c, m))}/h"></td>`;
    }).join('');
    filas.push(`<tr><th>${h}</th>${celdas}</tr>`);
  }
  cont.innerHTML = `<div class="fila" style="margin-bottom:12px">${selectorFecha()}
      <div style="flex:0 1 auto"><button id="btnNuevaReserva">+ Nueva reserva</button></div></div>
    ${!ui.sedeId && esAdmin() ? `<div class="aviso info">Mostrando <b>${esc(sede.nombre)}</b>. Elige una sede arriba para ver otra.</div>` : ''}
    <div class="tarjeta grilla"><h3>${esc(sede.nombre)} · ${fechaLarga(ui.fecha)}</h3>
      <div class="chips-cancha">${todas.map((c) => `<button class="opcion chico ${c.id === ui.canchaMovil ? 'sel' : ''}" data-cm="${c.id}">${esc(c.nombre)} · ${c.tipo}</button>`).join('')}</div>
      ${activas.length ? `<table><tr><th></th>${activas.map((c) => `<th>${esc(c.nombre)}<br><small>${c.tipo === 'F5' ? 'Fútbol 5' : 'Fútbol 8'}</small></th>`).join('')}</tr>${filas.join('')}</table>` : '<p class="suave">Esta sede no tiene canchas activas.</p>'}
      <p class="suave"><small>Haz clic en un espacio vacío para reservar, o en una reserva para gestionarla. 💵 = pagada.</small></p></div>
    <div class="tarjeta tabla-scroll"><h3>Listado del día (${reservas.length})</h3>
      <table><tr><th>Hora</th><th>Cancha</th><th>Cliente</th><th>Origen</th><th>Estado</th><th class="num">Precio</th><th>Pago</th><th>Código</th></tr>
      ${reservas.map((r) => `<tr data-r="${r.id}" style="cursor:pointer"><td>${hora(r.inicio)}–${hora(r.fin)}</td><td>${esc(r.cancha)}</td>
        <td class="titulo-celda" data-label="">${esc(r.cliente)} <small class="suave">${esc(r.cliente_telefono)}</small></td><td class="ocultar-movil">${esc(r.origen)}</td><td>${estadoTag(r.estado)}</td>
        <td class="num">${dinero(r.precio)}</td><td>${r.pagado ? '✅' : '—'}</td><td><code>${esc(r.codigo)}</code></td></tr>`).join('') || '<tr><td colspan="8" class="suave">Sin reservas.</td></tr>'}
      </table></div>`;
  enlazarFecha(cont);
  const nueva = (canchaId, h) => formModal('Nueva reserva', [
    { k: 'cancha_id', label: 'Cancha', type: 'select', opts: todas.map((c) => [c.id, `${c.nombre} (${c.tipo}) · ${c.con_franjas ? 'desde ' : ''}${dinero(c.precio_desde ?? c.precio_hora)}/h`]) },
    { k: 'fecha', label: 'Fecha', type: 'date', req: true },
    { k: 'hora', label: 'Hora inicio', type: 'select', opts: filas.map((_, i) => { const m = sede.hora_apertura * 60 + i * 30; const x = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; return [x, x]; }) },
    { k: 'duracion', label: 'Duración', type: 'select', opts: [[1, '1 hora'], [1.5, '1 ½ horas'], [2, '2 horas'], [2.5, '2 ½ horas'], [3, '3 horas']] },
    { k: 'nombre', label: 'Nombre del cliente', req: true },
    { k: 'telefono', label: 'Celular', type: 'tel', req: true },
    { k: 'email', label: 'Email (opcional)', type: 'email' },
    { k: 'origen', label: 'Origen', type: 'select', opts: [['mostrador', 'Mostrador'], ['telefono', 'Teléfono / WhatsApp']] },
    { k: 'pagado', label: 'Ya pagó', type: 'checkbox', def: false },
    { k: 'metodo_pago', label: 'Método de pago (si ya pagó)', type: 'select', opts: METODOS_PAGO },
    { k: 'notas', label: 'Notas', type: 'textarea' },
  ], { cancha_id: canchaId, fecha: ui.fecha, hora: h, duracion: 1 }, (v) => api('/api/reservas', { method: 'POST', body: { ...v, duracion: Number(v.duracion) } }), 'Reservar');
  $('#btnNuevaReserva').onclick = () => nueva(activas[0]?.id, null);
  cont.querySelectorAll('[data-cm]').forEach((b) => { b.onclick = () => { ui.canchaMovil = Number(b.dataset.cm); render(); }; });
  cont.querySelectorAll('[data-c]').forEach((td) => { td.onclick = () => nueva(Number(td.dataset.c), td.dataset.h); });
  cont.querySelectorAll('[data-r]').forEach((el) => { el.onclick = () => detalleReserva(reservas.find((r) => r.id === Number(el.dataset.r))); });
};

function detalleReserva(r) {
  const acciones = [];
  if (r.estado === 'pendiente') acciones.push(['confirmada', 'Confirmar', '']);
  if (['pendiente', 'confirmada'].includes(r.estado)) acciones.push(['completada', 'Marcar jugada', ''], ['no_asistio', 'No asistió', 'sec'], ['cancelada', 'Cancelar', 'peligro']);
  if (['cancelada', 'no_asistio'].includes(r.estado)) acciones.push(['confirmada', 'Reactivar', 'sec']);
  abrirModal(`<h2>Reserva <code>${esc(r.codigo)}</code></h2>
    <p>${estadoTag(r.estado)} ${r.pagado ? '<span class="etiqueta e-completada">Pagada</span>' : '<span class="etiqueta">Sin pagar</span>'}</p>
    <table>
      <tr><th>Sede / cancha</th><td>${esc(r.sede)} · ${esc(r.cancha)} (${r.tipo_cancha})</td></tr>
      <tr><th>Horario</th><td>${fechaLarga(r.inicio)} · ${hora(r.inicio)}–${hora(r.fin)}</td></tr>
      <tr><th>Cliente</th><td>${esc(r.cliente)}<br><a href="tel:${esc(r.cliente_telefono)}">${esc(r.cliente_telefono)}</a>
        · <a target="_blank" rel="noopener" href="https://wa.me/${esc(telInternacional(r.cliente_telefono))}">WhatsApp</a>${r.cliente_email ? `<br>${esc(r.cliente_email)}` : ''}</td></tr>
      <tr><th>Precio</th><td>${dinero(r.precio)}${r.pagado ? `<br><small class="suave">Cobrada${r.metodo_pago ? ' · ' + esc(nombreMetodo(r.metodo_pago)) : ''}${r.pagado_en ? ' · ' + esc(fechaHora(r.pagado_en)) : ''}</small>` : ''}</td></tr>
      <tr><th>Origen</th><td>${esc(r.origen)}</td></tr>
      ${r.notas ? `<tr><th>Notas</th><td>${esc(r.notas)}</td></tr>` : ''}
    </table>
    <details style="margin-top:10px"><summary style="cursor:pointer;font-weight:600">Historial de cambios</summary><div id="rHist" class="suave">Cargando…</div></details>
    <div id="rMsg"></div>
    ${['pendiente', 'confirmada'].includes(r.estado) ? `<a class="btn" style="background:#25d366;width:100%;margin-top:12px" target="_blank" rel="noopener"
      href="${esc(waConfirmar(r))}">💬 Enviar confirmación por WhatsApp</a>` : ''}
    <div class="acciones">
      <button class="sec" id="rCerrar">Cerrar</button>
      <button class="sec" id="rPago">${r.pagado ? 'Anular cobro' : '💵 Cobrar'}</button>
      ${acciones.map(([e, t, c]) => `<button class="${c}" data-e="${e}">${t}</button>`).join('')}
    </div>`);
  const cambiar = async (body) => {
    try { await api(`/api/reservas/${r.id}`, { method: 'PATCH', body }); cerrarModal(); render(); } catch (err) { aviso($('#rMsg'), err.message); }
  };
  $('#rCerrar').onclick = cerrarModal;
  api(`/api/reservas/${r.id}/historial`).then((h) => {
    const el = $('#rHist'); if (!el) return;
    el.innerHTML = h.length ? `<ul style="padding-left:18px;margin:6px 0">${h.map((x) => `<li><b>${esc(fechaHora(x.creado_en))}</b> · ${esc(x.usuario)}: ${esc(x.detalle || x.accion)}</li>`).join('')}</ul>` : 'Sin cambios registrados.';
  }).catch(() => {});
  $('#rPago').onclick = () => {
    if (r.pagado) { if (confirm('¿Anular el cobro de esta reserva? Saldrá de la caja del día.')) cambiar({ pagado: false }); return; }
    cobrarReserva(r);
  };
  $('#modalCuerpo').querySelectorAll('[data-e]').forEach((b) => {
    b.onclick = () => { if (b.dataset.e !== 'cancelada' || confirm('¿Cancelar esta reserva?')) cambiar({ estado: b.dataset.e }); };
  });
}

/** Registrar el cobro de una reserva eligiendo el método de pago */
function cobrarReserva(r) {
  formModal(`Cobrar reserva ${r.codigo}`, [
    { k: 'metodo_pago', label: `Método de pago · ${dinero(r.precio)}`, type: 'select', opts: METODOS_PAGO },
  ], { metodo_pago: 'efectivo' }, (v) => api(`/api/reservas/${r.id}`, { method: 'PATCH', body: { pagado: true, metodo_pago: v.metodo_pago } }), 'Registrar cobro');
}

// ---------- Ventas (punto de venta) ----------
const carrito = new Map();
VISTAS.ventas = async (cont) => {
  if (!ui.sedeId) {
    cont.innerHTML = `${selectorRango()}
      <div id="resumenCaja"></div>
      <div class="aviso info">Para registrar ventas de productos elige una sede en la parte superior.</div><div id="listaVentas"></div>`;
    enlazarRango(cont);
    await pintarResumenCaja($('#resumenCaja'));
    return pintarVentas($('#listaVentas'));
  }
  const inv = await api(`/api/inventario?sede_id=${ui.sedeId}`);
  const porId = new Map(inv.map((p) => [p.producto_id, p]));
  for (const id of carrito.keys()) if (!porId.has(id)) carrito.delete(id);
  const total = [...carrito].reduce((s, [id, n]) => s + porId.get(id).precio_venta * n, 0);
  const cats = [...new Set(inv.map((p) => p.categoria))];
  cont.innerHTML = `<div class="fila" style="align-items:start">
    <div class="tarjeta" style="flex:2 1 400px"><h3>Productos · ${esc(nombreSede(ui.sedeId))}</h3>
      <input id="buscarProd" placeholder="Buscar producto o SKU…" style="margin-bottom:10px">
      <div id="gridProd">${cats.map((cat) => `<h4 style="margin:10px 0 6px" class="suave">${esc(cat)}</h4><div class="opciones">
        ${inv.filter((p) => p.categoria === cat).map((p) => `<button class="opcion" data-p="${p.producto_id}" data-n="${esc((p.nombre + ' ' + p.sku).toLowerCase())}" ${p.stock <= 0 ? 'disabled' : ''}>
          ${esc(p.nombre)}<br><small>${dinero(p.precio_venta)} · stock ${p.stock}</small></button>`).join('')}</div>`).join('')}</div>
    </div>
    <div class="tarjeta" style="flex:1 1 300px" id="carritoCard"><h3>Venta actual</h3>
      ${carrito.size ? `<table class="carrito">${[...carrito].map(([id, n]) => { const p = porId.get(id); return `<tr><td>${esc(p.nombre)}</td>
        <td><input type="number" min="0" max="${p.stock}" value="${n}" data-q="${id}"></td><td class="num">${dinero(p.precio_venta * n)}</td></tr>`; }).join('')}
        <tr><th colspan="2">Total</th><th class="num" style="font-size:18px">${dinero(total)}</th></tr></table>
        <label for="metodo" style="margin-top:10px">Método de pago</label>
        <select id="metodo"><option value="efectivo">Efectivo</option><option value="tarjeta">Tarjeta</option><option value="transferencia">Transferencia / Nequi / Daviplata</option><option value="otro">Otro</option></select>
        <div id="vMsg"></div>
        <div class="acciones" style="display:flex;gap:8px;margin-top:12px"><button class="sec" id="vVaciar">Vaciar</button><button id="vCobrar" style="flex:1">Cobrar ${dinero(total)}</button></div>`
        : '<p class="suave">Toca un producto para agregarlo.</p>'}
    </div></div>
    <h3 class="titulo-rango" style="margin-top:6px">💰 Ventas realizadas</h3>${selectorRango()}<div id="resumenCaja"></div><div id="listaVentas"></div>
    ${carrito.size ? `<div class="barra-cobro"><span class="total">🛒 ${[...carrito.values()].reduce((a, b) => a + b, 0)} · ${dinero(total)}</span>
      <button id="vIrCarrito">Ver y cobrar</button></div>` : ''}`;
  enlazarRango(cont);
  if (carrito.size) $('#vIrCarrito').onclick = () => $('#carritoCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('#buscarProd').oninput = (e) => { const q = e.target.value.toLowerCase(); cont.querySelectorAll('[data-n]').forEach((b) => b.classList.toggle('oculto', !b.dataset.n.includes(q))); };
  cont.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => {
    const id = Number(b.dataset.p); const n = (carrito.get(id) || 0) + 1;
    if (n > porId.get(id).stock) return alert('No hay más stock de este producto');
    carrito.set(id, n); render(); }; });
  cont.querySelectorAll('[data-q]').forEach((i) => { i.onchange = () => {
    const id = Number(i.dataset.q); const n = Math.max(0, Math.min(Number(i.value) || 0, porId.get(id).stock));
    if (n) carrito.set(id, n); else carrito.delete(id); render(); }; });
  if (carrito.size) {
    $('#vVaciar').onclick = () => { carrito.clear(); render(); };
    $('#vCobrar').onclick = async (e) => {
      e.target.disabled = true;
      try {
        await api('/api/ventas', { method: 'POST', body: { sede_id: ui.sedeId, metodo_pago: $('#metodo').value, items: [...carrito].map(([producto_id, cantidad]) => ({ producto_id, cantidad })) } });
        carrito.clear(); render();
      } catch (err) { aviso($('#vMsg'), err.message); e.target.disabled = false; }
    };
  }
  pintarResumenCaja($('#resumenCaja'));
  pintarVentas($('#listaVentas'));
};

/** Caja del día: productos + reservas de cancha cobradas, desglose por método y reservas por cobrar */
async function pintarResumenCaja(el) {
  const r = await api(`/api/ventas/resumen?${qsRango()}&${qsSede()}`);
  const varias = !ui.sedeId;
  const periodo = unDia() ? 'del día' : 'del periodo';
  const cuando = (ts) => (unDia() ? horaDe(ts) : fechaHora(ts));
  el.innerHTML = `<p class="suave" style="margin:-4px 0 10px">${textoRango()}${varias ? ' · todas las sedes' : ' · ' + esc(nombreSede(ui.sedeId))}</p><div class="kpis">
      <div class="kpi"><div class="t">🛒 Productos (${r.productos.ventas} ventas)</div><div class="v">${dinero(r.productos.total)}</div></div>
      <div class="kpi"><div class="t">⚽ Canchas (${r.canchas.reservas} cobradas)</div><div class="v">${dinero(r.canchas.total)}</div></div>
      <div class="kpi" style="border-color:var(--verde)"><div class="t">💰 Total ${periodo}</div><div class="v" style="color:var(--verde-osc)">${dinero(r.total)}</div></div>
    </div>
    ${!unDia() ? `<div class="tarjeta tabla-scroll"><h3>📅 Ingresos por día</h3><table class="no-resp compacta"><tr><th>Fecha</th><th class="num">Productos</th><th class="num">Canchas</th><th class="num">Total</th></tr>
      ${r.por_dia.map((x) => `<tr${x.total ? '' : ' class="dia-vacio"'}><td>${esc(new Date(x.fecha + 'T12:00:00').toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' }))}</td><td class="num">${dinero(x.productos)}</td><td class="num">${dinero(x.canchas)}</td><td class="num"><b>${dinero(x.total)}</b></td></tr>`).join('')}
      <tr><th>Total</th><th class="num">${dinero(r.productos.total)}</th><th class="num">${dinero(r.canchas.total)}</th><th class="num">${dinero(r.total)}</th></tr></table></div>` : ''}
    ${r.por_metodo.length ? `<div class="tarjeta tabla-scroll"><h3>Caja por método de pago</h3><table class="no-resp compacta"><tr><th>Método</th><th class="num">Productos</th><th class="num">Canchas</th><th class="num">Total</th></tr>
      ${r.por_metodo.map((m) => `<tr><td>${esc(nombreMetodo(m.metodo_pago).replace(' / Nequi / Daviplata', ''))}</td><td class="num">${dinero(m.productos)}</td><td class="num">${dinero(m.canchas)}</td><td class="num"><b>${dinero(m.total)}</b></td></tr>`).join('')}</table></div>` : ''}
    <div class="tarjeta tabla-scroll"><h3>⚽ Reservas por cobrar (${r.reservas_por_cobrar.length})</h3>
      ${r.reservas_por_cobrar.length ? `<table><tr><th>${unDia() ? 'Hora' : 'Partido'}</th>${varias ? '<th>Sede</th>' : ''}<th>Cancha</th><th>Cliente</th><th>Estado</th><th class="num">Valor</th><th></th></tr>
      ${r.reservas_por_cobrar.map((x) => `<tr><td>${unDia() ? '' : esc(fechaCorta(x.inicio.slice(0, 10))) + ' · '}${hora(x.inicio)}–${hora(x.fin)}</td>${varias ? `<td>${esc(x.sede)}</td>` : ''}<td>${esc(x.cancha)}</td>
        <td class="titulo-celda" data-label="">${esc(x.cliente)}</td><td>${estadoTag(x.estado)}</td><td class="num">${dinero(x.precio)}</td>
        <td class="acciones-celda" data-label=""><button class="chico" data-cobrar="${x.id}">💵 Cobrar</button></td></tr>`).join('')}</table>`
        : `<p class="suave">No hay reservas pendientes de cobro ${unDia() ? 'para este día' : 'en este periodo'}.</p>`}</div>
    <div class="tarjeta tabla-scroll"><h3>✅ Reservas cobradas (${r.reservas_cobradas.length} · ${dinero(r.canchas.total)})</h3>
      ${r.reservas_cobradas.length ? `<table><tr><th>Cobro</th>${varias ? '<th>Sede</th>' : ''}<th>Reserva</th><th>Cliente</th><th>Pago</th><th class="num">Valor</th></tr>
      ${r.reservas_cobradas.map((x) => `<tr><td>${cuando(x.pagado_en)}</td>${varias ? `<td>${esc(x.sede)}</td>` : ''}<td>${esc(x.cancha)} · ${fechaLarga(x.inicio)} ${hora(x.inicio)}</td>
        <td class="titulo-celda" data-label="">${esc(x.cliente)}</td><td>${esc(nombreMetodo(x.metodo_pago))}</td><td class="num">${dinero(x.precio)}</td></tr>`).join('')}</table>`
        : `<p class="suave">No se cobraron reservas ${unDia() ? 'este día' : 'en este periodo'}.</p>`}</div>`;
  prepararTablas(el);
  el.querySelectorAll('[data-cobrar]').forEach((b) => { b.onclick = () => cobrarReserva(r.reservas_por_cobrar.find((x) => x.id === Number(b.dataset.cobrar))); });
}

async function pintarVentas(el) {
  const ventas = await api(`/api/ventas?${qsRango()}&${qsSede()}`);
  const validas = ventas.filter((v) => !v.anulada);
  el.innerHTML = `<div class="tarjeta tabla-scroll"><h3>🛒 Ventas de productos · ${textoRango()} · ${validas.length} · ${dinero(validas.reduce((s, v) => s + v.total, 0))}</h3>
    <table><tr><th>#</th><th>${unDia() ? 'Hora' : 'Fecha'}</th>${ui.sedeId ? '' : '<th>Sede</th>'}<th>Productos</th><th>Pago</th><th>Vendedor</th><th class="num">Total</th>${esAdmin() ? '<th></th>' : ''}</tr>
    ${ventas.map((v) => `<tr style="${v.anulada ? 'text-decoration:line-through;color:#94a3b8' : ''}"><td>${v.id}</td><td>${unDia() ? horaDe(v.creado_en) : fechaHora(v.creado_en)}</td>
      ${ui.sedeId ? '' : `<td>${esc(v.sede)}</td>`}<td>${v.items.map((i) => `${i.cantidad}× ${esc(i.producto)}`).join(', ')}</td><td>${esc(v.metodo_pago)}</td>
      <td>${esc(v.vendedor)}</td><td class="num">${dinero(v.total)}</td>
      ${esAdmin() ? `<td>${v.anulada ? 'Anulada' : `<button class="sec chico" data-anular="${v.id}">Anular</button>`}</td>` : ''}</tr>`).join('') || '<tr><td colspan="8" class="suave">Sin ventas.</td></tr>'}
    </table></div>`;
  el.querySelectorAll('[data-anular]').forEach((b) => { b.onclick = async () => {
    if (!confirm(`¿Anular la venta #${b.dataset.anular}? El stock se devolverá al inventario.`)) return;
    try { await api(`/api/ventas/${b.dataset.anular}/anular`, { method: 'POST' }); render(); } catch (err) { alert(err.message); }
  }; });
}

// ---------- Inventario ----------
VISTAS.inventario = async (cont) => {
  const [inv, movs] = await Promise.all([
    api(`/api/inventario?${qsSede()}`),
    api(`/api/inventario/movimientos?desde=${ui.fecha}&${qsSede()}`),
  ]);
  const varias = !ui.sedeId;
  cont.innerHTML = `<div class="tarjeta tabla-scroll"><h3>Stock actual${varias ? ' · todas las sedes' : ' · ' + esc(nombreSede(ui.sedeId))}</h3>
    <input id="buscarInv" placeholder="Buscar…" style="margin-bottom:10px;max-width:300px">
    <table><tr>${varias ? '<th>Sede</th>' : ''}<th>SKU</th><th>Producto</th><th>Categoría</th><th class="num">Stock</th><th class="num">Mínimo</th><th></th></tr>
    ${inv.map((p) => `<tr data-n="${esc((p.nombre + ' ' + p.sku + ' ' + p.categoria).toLowerCase())}">${varias ? `<td>${esc(p.sede)}</td>` : ''}<td class="ocultar-movil"><code>${esc(p.sku)}</code></td>
      <td class="titulo-celda" data-label="">${esc(p.nombre)}</td><td class="ocultar-movil">${esc(p.categoria)}</td>
      <td class="num"><b>${p.stock}</b> ${p.bajo_minimo ? '<span class="etiqueta e-cancelada">Bajo</span>' : ''}</td><td class="num">${p.stock_minimo}</td>
      <td class="acciones-celda" data-label="" style="white-space:nowrap"><button class="chico" data-mov="entrada" data-s="${p.sede_id}" data-p="${p.producto_id}">+ Entrada</button>
        <button class="sec chico" data-mov="salida" data-s="${p.sede_id}" data-p="${p.producto_id}">− Salida</button>
        <button class="sec chico" data-mov="ajuste" data-s="${p.sede_id}" data-p="${p.producto_id}">Conteo</button>
        ${esAdmin() ? `<button class="sec chico" data-min="1" data-s="${p.sede_id}" data-p="${p.producto_id}">Mín.</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="suave">No hay productos. Créalos en "Productos".</td></tr>'}
    </table></div>
    <div class="fila" style="margin-bottom:12px">${selectorFecha()}</div>
    <div class="tarjeta tabla-scroll"><h3>Movimientos del ${fechaLarga(ui.fecha)}</h3>
    <table><tr><th>Hora</th>${varias ? '<th>Sede</th>' : ''}<th>Producto</th><th>Tipo</th><th class="num">Cantidad</th><th class="num">Stock final</th><th>Motivo</th><th>Usuario</th></tr>
    ${movs.map((m) => `<tr><td>${horaDe(m.creado_en)}</td>${varias ? `<td>${esc(m.sede)}</td>` : ''}<td>${esc(m.producto)}</td><td>${esc(m.tipo)}</td>
      <td class="num" style="color:${m.cantidad > 0 ? 'var(--verde)' : 'var(--rojo)'}">${m.cantidad > 0 ? '+' : ''}${m.cantidad}</td><td class="num">${m.stock_resultante}</td>
      <td>${esc(m.motivo || '')}</td><td>${esc(m.usuario)}</td></tr>`).join('') || '<tr><td colspan="8" class="suave">Sin movimientos.</td></tr>'}
    </table></div>`;
  enlazarFecha(cont);
  $('#buscarInv').oninput = (e) => { const q = e.target.value.toLowerCase(); cont.querySelectorAll('tr[data-n]').forEach((tr) => tr.classList.toggle('oculto', !tr.dataset.n.includes(q))); };
  cont.querySelectorAll('[data-mov]').forEach((b) => { b.onclick = () => {
    const tipo = b.dataset.mov; const p = inv.find((x) => x.producto_id === Number(b.dataset.p) && x.sede_id === Number(b.dataset.s));
    const titulos = { entrada: 'Entrada de inventario', salida: 'Salida de inventario', ajuste: 'Conteo físico (ajuste)' };
    const campos = tipo === 'ajuste'
      ? [{ k: 'stock_real', label: `Cantidad contada (sistema: ${p.stock})`, type: 'number', min: 0, req: true }, { k: 'motivo', label: 'Motivo', req: true, def: 'Conteo de cierre' }]
      : [{ k: 'cantidad', label: 'Cantidad', type: 'number', min: 1, req: true },
        { k: 'motivo', label: 'Motivo', req: tipo === 'salida', def: tipo === 'entrada' ? 'Compra a proveedor' : '', ayuda: tipo === 'salida' ? 'Ej.: producto dañado, vencido, consumo interno. Las ventas se descuentan solas.' : '' }];
    formModal(`${titulos[tipo]} · ${p.nombre}`, campos, {}, (v) => api('/api/inventario/movimientos', { method: 'POST', body: { ...v, tipo, sede_id: p.sede_id, producto_id: p.producto_id } }), 'Registrar');
  }; });
  cont.querySelectorAll('[data-min]').forEach((b) => { b.onclick = () => {
    const p = inv.find((x) => x.producto_id === Number(b.dataset.p) && x.sede_id === Number(b.dataset.s));
    formModal(`Stock mínimo · ${p.nombre} · ${p.sede}`, [{ k: 'stock_minimo', label: 'Mínimo (alerta)', type: 'number', min: 0, req: true }], { stock_minimo: p.stock_minimo },
      (v) => api('/api/inventario/minimo', { method: 'PUT', body: { ...v, sede_id: p.sede_id, producto_id: p.producto_id } }));
  }; });
};

// ---------- Productos (admin) ----------
VISTAS.catalogo = async (cont) => {
  const prods = await api('/api/productos?todos=true');
  const campos = (nuevo) => [
    { k: 'sku', label: 'SKU / código', req: true }, { k: 'nombre', label: 'Nombre', req: true },
    { k: 'categoria', label: 'Categoría', def: 'Bebidas' },
    { k: 'precio_venta', label: 'Precio de venta', type: 'number', min: 0, step: 'any', req: true },
    { k: 'costo', label: 'Costo', type: 'number', min: 0, step: 'any', def: 0 },
    ...(nuevo ? [{ k: 'stock_minimo', label: 'Stock mínimo por sede', type: 'number', min: 0, def: 0 }] : []),
    { k: 'activo', label: 'Activo', type: 'checkbox' },
  ];
  cont.innerHTML = `<div class="tarjeta tabla-scroll"><div class="fila"><h3 style="flex:1">Catálogo de productos (todas las sedes)</h3>
    <div style="flex:0"><button id="btnNuevoProd">+ Producto</button></div></div>
    <p class="suave">Al crear un producto queda disponible en todas las sedes con stock 0. Luego registra la entrada en Inventario.</p>
    <div class="fila filtros-prod">
      <div style="flex:2 1 240px"><label for="fProdQ">Buscar por SKU o nombre</label>
        <input id="fProdQ" type="search" placeholder="Ej. AGUA-600 o agua" autocomplete="off" value="${esc(ui.filtroProd?.q || '')}"></div>
      <div><label for="fProdCat">Categoría</label><select id="fProdCat"><option value="">Todas</option>
        ${[...new Set(prods.map((p) => p.categoria))].sort().map((c) => `<option ${ui.filtroProd?.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <div><label for="fProdEst">Estado</label><select id="fProdEst">
        ${[['', 'Todos'], ['1', 'Activos'], ['0', 'Inactivos']].map(([v, t]) => `<option value="${v}" ${(ui.filtroProd?.est || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    </div>
    <p class="suave" id="fProdCuenta" style="margin:8px 0"></p>
    <table id="tablaProd"><tr><th>SKU</th><th>Nombre</th><th>Categoría</th><th class="num">Precio</th><th class="num">Costo</th><th class="num">Margen</th><th>Estado</th><th></th></tr>
    ${prods.map((p) => `<tr data-pid="${p.id}"><td><code>${esc(p.sku)}</code></td><td class="titulo-celda" data-label="">${esc(p.nombre)}</td><td>${esc(p.categoria)}</td><td class="num">${dinero(p.precio_venta)}</td>
      <td class="num">${dinero(p.costo)}</td><td class="num">${p.precio_venta ? Math.round((1 - p.costo / p.precio_venta) * 100) + '%' : '-'}</td>
      <td>${p.activo ? 'Activo' : '<span class="suave">Inactivo</span>'}</td><td class="acciones-celda" data-label=""><button class="sec chico" data-e="${p.id}">Editar</button></td></tr>`).join('')}
    <tr id="prodVacio" class="oculto"><td colspan="8" class="suave">Ningún producto coincide con la búsqueda.</td></tr>
    </table></div>`;
  // Buscador: SKU o nombre (sin importar mayúsculas ni tildes), más filtros de categoría y estado
  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const filtrar = () => {
    ui.filtroProd = { q: $('#fProdQ').value, cat: $('#fProdCat').value, est: $('#fProdEst').value };
    const q = norm(ui.filtroProd.q);
    let n = 0;
    const visibles = [];
    prods.forEach((p) => {
      const ok = (!q || norm(p.sku).includes(q) || norm(p.nombre).includes(q))
        && (!ui.filtroProd.cat || p.categoria === ui.filtroProd.cat)
        && (ui.filtroProd.est === '' || String(Number(p.activo)) === ui.filtroProd.est);
      cont.querySelector(`tr[data-pid="${p.id}"]`).classList.toggle('oculto', !ok);
      if (ok) { n++; visibles.push(p); }
    });
    $('#prodVacio').classList.toggle('oculto', n > 0);
    $('#fProdCuenta').textContent = n === prods.length ? `${prods.length} productos` : `${n} de ${prods.length} productos`;
    return visibles;
  };
  $('#fProdQ').oninput = filtrar;
  $('#fProdCat').onchange = filtrar;
  $('#fProdEst').onchange = filtrar;
  // Enter: si hay una sola coincidencia (o un SKU exacto, p. ej. con lector de código de barras), abre su edición
  $('#fProdQ').onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const vis = filtrar();
    const exacto = vis.find((p) => norm(p.sku) === norm(e.target.value));
    const p = exacto || (vis.length === 1 ? vis[0] : null);
    if (p) cont.querySelector(`[data-e="${p.id}"]`).click();
  };
  filtrar();
  if (!esMovil()) $('#fProdQ').focus();
  $('#btnNuevoProd').onclick = () => formModal('Nuevo producto', campos(true), {}, (v) => api('/api/productos', { method: 'POST', body: v }));
  cont.querySelectorAll('[data-e]').forEach((b) => { b.onclick = () => {
    const p = prods.find((x) => x.id === Number(b.dataset.e));
    formModal('Editar producto', campos(false), p, (v) => api(`/api/productos/${p.id}`, { method: 'PUT', body: v }));
  }; });
};

// ---------- Sedes, canchas y usuarios (admin) ----------
VISTAS.config = async (cont) => {
  const [sedes, canchas, usuarios, todasTarifas] = await Promise.all([api('/api/sedes'), api('/api/canchas'), api('/api/usuarios'), api('/api/tarifas')]);
  ui.sedes = sedes;
  const horas = Array.from({ length: 25 }, (_, i) => [i, `${i}:00`]);
  const camposSede = [{ k: 'nombre', label: 'Nombre', req: true }, { k: 'direccion', label: 'Dirección' }, { k: 'telefono', label: 'Teléfono' },
    { k: 'hora_apertura', label: 'Abre', type: 'select', opts: horas.slice(0, 24) }, { k: 'hora_cierre', label: 'Cierra', type: 'select', opts: horas.slice(1) },
    { k: 'whatsapp_avisos', label: 'WhatsApp del coordinador (recibe cada reserva web)', type: 'tel',
      ayuda: 'Uno o varios celulares separados por coma. Ej.: 3001234567, 3109876543' },
    { k: 'activa', label: 'Activa', type: 'checkbox' }];
  const camposCancha = [{ k: 'sede_id', label: 'Sede', type: 'select', opts: opcionesSedes() }, { k: 'nombre', label: 'Nombre', req: true },
    { k: 'tipo', label: 'Tipo', type: 'select', opts: [['F5', 'Fútbol 5'], ['F8', 'Fútbol 8']] },
    { k: 'precio_hora', label: 'Precio por hora base', type: 'number', min: 0, step: 'any', req: true,
      ayuda: 'Se usa cuando la sede no tiene tarifas por franja para este tipo de cancha.' }, { k: 'activa', label: 'Activa', type: 'checkbox' }];
  const camposUsuario = (nuevo) => [{ k: 'nombre', label: 'Nombre', req: true }, { k: 'email', label: 'Email (usuario de ingreso)', type: 'email', req: true },
    { k: 'rol', label: 'Rol', type: 'select', opts: [['operador', 'Operador (una sede)'], ['admin', 'Administrador (todas las sedes)']] },
    { k: 'sede_id', label: 'Sede (para operador)', type: 'select', opts: [['', '—'], ...opcionesSedes()] },
    { k: 'password', label: nuevo ? 'Contraseña (mín. 8)' : 'Nueva contraseña (vacío = no cambiar)', type: 'password', req: nuevo },
    { k: 'activo', label: 'Activo', type: 'checkbox' }];
  const fixNum = (v) => ({ ...v, hora_apertura: Number(v.hora_apertura), hora_cierre: Number(v.hora_cierre) });
  cont.innerHTML = `
    <div class="tarjeta tabla-scroll"><div class="fila"><h3 style="flex:1">Sedes</h3><div style="flex:0"><button id="nSede">+ Sede</button></div></div>
      <table><tr><th>Nombre</th><th>Dirección</th><th>Teléfono</th><th>Horario</th><th>Coordinador (WhatsApp)</th><th>Canchas</th><th>Tarifas</th><th>Estado</th><th></th></tr>
      ${sedes.map((s) => `<tr><td>${esc(s.nombre)}</td><td>${esc(s.direccion || '')}</td><td>${esc(s.telefono || '')}</td><td>${s.hora_apertura}:00–${s.hora_cierre}:00</td><td>${s.whatsapp_avisos ? esc(s.whatsapp_avisos) : '<span class="suave">Sin configurar</span>'}</td>
        <td>${canchas.filter((c) => c.sede_id === s.id).length}</td>
        <td>${(() => { const n = todasTarifas.filter((t) => t.sede_id === s.id).length; return n ? `${n} franja${n > 1 ? 's' : ''}` : '<span class="suave">Precio fijo</span>'; })()}</td>
        <td>${s.activa ? 'Activa' : 'Inactiva'}</td>
        <td style="white-space:nowrap"><button class="sec chico" data-s="${s.id}">Editar</button> <button class="chico" data-tarifas="${s.id}">💲 Tarifas y horarios</button></td></tr>`).join('')}</table></div>
    <div class="tarjeta tabla-scroll"><div class="fila"><h3 style="flex:1">Canchas</h3><div style="flex:0"><button id="nCancha" ${sedes.length ? '' : 'disabled'}>+ Cancha</button></div></div>
      <table><tr><th>Sede</th><th>Cancha</th><th>Tipo</th><th class="num">Precio/hora base</th><th>Estado</th><th></th></tr>
      ${canchas.map((c) => `<tr><td>${esc(c.sede)}</td><td>${esc(c.nombre)}</td><td>${c.tipo === 'F5' ? 'Fútbol 5' : 'Fútbol 8'}</td><td class="num">${dinero(c.precio_hora)}</td>
        <td>${c.activa ? 'Activa' : 'Inactiva'}</td><td><button class="sec chico" data-c="${c.id}">Editar</button></td></tr>`).join('')}</table></div>
    <div class="tarjeta tabla-scroll"><div class="fila"><h3 style="flex:1">Usuarios (empleados)</h3><div style="flex:0"><button id="nUsuario">+ Usuario</button></div></div>
      <table><tr><th>Nombre</th><th>Email</th><th>Rol</th><th>Sede</th><th>Estado</th><th></th></tr>
      ${usuarios.map((u) => `<tr><td>${esc(u.nombre)}</td><td>${esc(u.email)}</td><td>${u.rol === 'admin' ? 'Admin' : 'Operador'}</td><td>${esc(u.sede || 'Todas')}</td>
        <td>${u.activo ? 'Activo' : '<span class="suave">Inactivo</span>'}</td><td><button class="sec chico" data-u="${u.id}">Editar</button></td></tr>`).join('')}</table></div>`;
  $('#nSede').onclick = () => formModal('Nueva sede', camposSede, { hora_apertura: 8, hora_cierre: 23 }, (v) => api('/api/sedes', { method: 'POST', body: fixNum(v) }).then(recargarSedes));
  $('#nCancha').onclick = () => formModal('Nueva cancha', camposCancha, { sede_id: ui.sedeId || sedes[0]?.id }, (v) => api('/api/canchas', { method: 'POST', body: v }));
  $('#nUsuario').onclick = () => formModal('Nuevo usuario', camposUsuario(true), {}, (v) => api('/api/usuarios', { method: 'POST', body: v }));
  cont.querySelectorAll('[data-tarifas]').forEach((b) => { b.onclick = () => abrirTarifas(sedes.find((x) => x.id === Number(b.dataset.tarifas))); });
  cont.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => { const s = sedes.find((x) => x.id === Number(b.dataset.s));
    formModal('Editar sede', camposSede, s, (v) => api(`/api/sedes/${s.id}`, { method: 'PUT', body: fixNum(v) }).then(recargarSedes)); }; });
  cont.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => { const c = canchas.find((x) => x.id === Number(b.dataset.c));
    formModal('Editar cancha', camposCancha, c, (v) => api(`/api/canchas/${c.id}`, { method: 'PUT', body: v })); }; });
  cont.querySelectorAll('[data-u]').forEach((b) => { b.onclick = () => { const u = usuarios.find((x) => x.id === Number(b.dataset.u));
    formModal('Editar usuario', camposUsuario(false), u, (v) => api(`/api/usuarios/${u.id}`, { method: 'PUT', body: v })); }; });
};
// ---------- Tarifas por franja (precios y horarios según día y hora) ----------
async function abrirTarifas(sede, editando = null, msg = '') {
  const lista = await api(`/api/tarifas?sede_id=${sede.id}`);
  const opcHoras = [];
  for (let m = sede.hora_apertura * 60; m <= sede.hora_cierre * 60; m += 30) opcHoras.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  const f = editando || { tipo: 'F5', dias: [1, 2, 3, 4, 5], desde: opcHoras[0], hasta: opcHoras[opcHoras.length - 1], precio_hora: '', nombre: '' };
  const filas = (tipo) => lista.filter((t) => t.tipo === tipo);
  const tabla = (tipo) => {
    const fs = filas(tipo);
    return `<h3 style="margin-top:14px">${tipo === 'F5' ? 'Fútbol 5' : 'Fútbol 8'}</h3>${fs.length ? `<table><tr><th>Franja</th><th>Días</th><th>Horario</th><th class="num">Precio/h</th><th></th></tr>
      ${fs.map((t) => `<tr><td class="titulo-celda" data-label="">${esc(t.nombre || '—')}</td><td data-label="Días">${esc(t.dias_texto)}</td><td data-label="Horario">${t.desde}–${t.hasta}</td>
        <td class="num" data-label="Precio/h"><b>${dinero(t.precio_hora)}</b></td>
        <td class="acciones-celda" data-label="" style="white-space:nowrap"><button class="sec chico" data-ed="${t.id}">Editar</button> <button class="sec chico" data-del="${t.id}">Eliminar</button></td></tr>`).join('')}</table>`
      : '<p class="suave">Sin franjas: se usa el horario general de la sede y el precio base de cada cancha.</p>'}`;
  };
  abrirModal(`<h2>💲 Tarifas y horarios · ${esc(sede.nombre)}</h2>
    <p class="suave" style="font-size:13px">Define precios por <b>día y franja horaria</b> (ej. Lun–Vie 8:00–17:00 a un valor y 17:00–23:00 a otro; Sáb–Dom otro valor).
      Si un tipo de cancha tiene franjas, <b>solo se puede reservar dentro de ellas</b>: así defines también el horario de cada día.
      Horario general de la sede: ${sede.hora_apertura}:00–${sede.hora_cierre}:00.</p>
    <div class="tabla-scroll">${tabla('F5')}${tabla('F8')}</div>
    <div class="tarjeta" style="margin-top:14px;background:var(--fondo)">
      <h3 style="margin-top:0">${editando ? 'Editar franja' : '+ Nueva franja'}</h3>
      <form id="fTarifa">
        <div class="fila">
          <div><label for="tTipo">Tipo de cancha</label><select id="tTipo"><option value="F5" ${f.tipo === 'F5' ? 'selected' : ''}>Fútbol 5</option><option value="F8" ${f.tipo === 'F8' ? 'selected' : ''}>Fútbol 8</option></select></div>
          <div><label for="tNombre">Nombre (opcional)</label><input id="tNombre" maxlength="40" placeholder="Ej. Hora pico" value="${esc(f.nombre || '')}"></div>
        </div>
        <label style="margin-top:10px">Días</label>
        <div class="opciones" id="tDias">${DIAS.map(([n, l, nom]) => `<button type="button" class="opcion chico ${f.dias.includes(n) ? 'sel' : ''}" data-d="${n}" title="${nom}" style="min-width:42px">${l}</button>`).join('')}
          <button type="button" class="sec chico" data-pre="1,2,3,4,5">Lun–Vie</button><button type="button" class="sec chico" data-pre="6,7">Sáb–Dom</button><button type="button" class="sec chico" data-pre="1,2,3,4,5,6,7">Todos</button></div>
        <div class="fila" style="margin-top:10px">
          <div><label for="tDesde">Desde</label><select id="tDesde">${opcHoras.slice(0, -1).map((h) => `<option ${h === f.desde ? 'selected' : ''}>${h}</option>`).join('')}</select></div>
          <div><label for="tHasta">Hasta</label><select id="tHasta">${opcHoras.slice(1).map((h) => `<option ${h === f.hasta ? 'selected' : ''}>${h}</option>`).join('')}</select></div>
          <div><label for="tPrecio">Precio por hora</label><input id="tPrecio" type="number" min="0" step="any" required value="${esc(f.precio_hora)}"></div>
        </div>
        <div id="tMsg">${msg ? `<div class="aviso ok">${esc(msg)}</div>` : ''}</div>
        <div class="acciones">${editando ? '<button type="button" class="sec" id="tCancelarEd">Cancelar edición</button>' : ''}<button>${editando ? 'Guardar cambios' : 'Agregar franja'}</button></div>
      </form>
    </div>
    <div class="acciones"><button class="sec" id="tCerrar">Cerrar</button></div>`);
  const dias = new Set(f.dias);
  const pintarDias = () => $('#tDias').querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('sel', dias.has(Number(b.dataset.d))));
  $('#tDias').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pre) { dias.clear(); b.dataset.pre.split(',').forEach((d) => dias.add(Number(d))); }
    else if (b.dataset.d) { const d = Number(b.dataset.d); if (dias.has(d)) dias.delete(d); else dias.add(d); }
    pintarDias();
  };
  $('#tCerrar').onclick = () => { cerrarModal(); render(); };
  if (editando) $('#tCancelarEd').onclick = () => abrirTarifas(sede);
  $('#fTarifa').onsubmit = async (e) => {
    e.preventDefault();
    const body = { sede_id: sede.id, tipo: $('#tTipo').value, nombre: $('#tNombre').value, dias: [...dias], desde: $('#tDesde').value, hasta: $('#tHasta').value, precio_hora: Number($('#tPrecio').value) };
    try {
      await api(editando ? `/api/tarifas/${editando.id}` : '/api/tarifas', { method: editando ? 'PUT' : 'POST', body });
      abrirTarifas(sede, null, editando ? 'Franja actualizada' : 'Franja agregada');
    } catch (err) { aviso($('#tMsg'), err.message); }
  };
  $('#modalCuerpo').querySelectorAll('[data-ed]').forEach((b) => { b.onclick = () => abrirTarifas(sede, lista.find((t) => t.id === Number(b.dataset.ed))); });
  $('#modalCuerpo').querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => {
    const t = lista.find((x) => x.id === Number(b.dataset.del));
    if (!confirm(`¿Eliminar la franja ${t.dias_texto} ${t.desde}–${t.hasta} (${t.tipo})?`)) return;
    try { await api(`/api/tarifas/${t.id}`, { method: 'DELETE' }); abrirTarifas(sede, null, 'Franja eliminada'); } catch (err) { alert(err.message); }
  }; });
}

async function recargarSedes() {
  ui.sedes = await api('/api/sedes');
  $('#selSede').innerHTML = '<option value="">Todas las sedes</option>' + ui.sedes.map((s) => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('');
  $('#selSede').value = ui.sedeId || '';
}

// ---------- Contenido: marca, color, imágenes y textos (admin) ----------
/** Reduce y comprime la foto en el celular antes de subirla (las fotos de teléfono pesan varios MB). */
async function comprimirImagen(file, { max = 1600, tipo = 'image/jpeg', calidad = 0.82 } = {}) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  const ctx = cv.getContext('2d');
  if (tipo === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); }
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((r) => cv.toBlob(r, tipo, calidad));
}
async function subirImagen(file, params, opciones) {
  const blob = await comprimirImagen(file, opciones);
  const res = await fetch(`/api/contenido/imagenes?${new URLSearchParams(params)}`, {
    method: 'POST', headers: { 'content-type': blob.type, authorization: 'Bearer ' + sesion.token }, body: blob,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'No se pudo subir la imagen');
  return data;
}
async function refrescarMarca() {
  try { window.aplicarContenido(await (await fetch('/api/public/contenido', { cache: 'no-cache' })).json()); } catch { /* */ }
}

VISTAS.contenido = async (cont) => {
  const [c, canchas] = await Promise.all([api('/api/contenido'), api('/api/canchas')]);
  const imgs = (tipo, canchaId) => c.imagenes.filter((i) => i.tipo === tipo && (canchaId === undefined || i.cancha_id === canchaId));
  const miniaturas = (lista, conTitulo) => lista.map((i) => `<figure class="mini">
      <img src="${esc(i.url)}" alt="">
      ${conTitulo ? `<input data-tit="${i.id}" value="${esc(i.titulo || '')}" placeholder="Título" maxlength="80">` : ''}
      <button class="peligro chico" data-borrar="${i.id}" title="Eliminar">✕</button></figure>`).join('');
  const subir = (id, texto, multiple = true) => `<label class="btn sec subir">${texto}<input type="file" id="${id}" accept="image/jpeg,image/png,image/webp" ${multiple ? 'multiple' : ''} hidden></label>`;
  const servTxt = (c.servicios || []).map((s) => `${s.icono || ''} | ${s.titulo || ''} | ${s.texto || ''}`).join('\n');
  const rd = c.responsable_datos || {};
  const porSede = {};
  canchas.forEach((k) => { (porSede[k.sede] = porSede[k.sede] || []).push(k); });
  cont.innerHTML = `<div class="contenido-ed">
    <div class="tarjeta"><h3>🎨 Marca</h3>
      <div class="fila">
        <div><label for="cNombre">Nombre del negocio</label><input id="cNombre" maxlength="60" value="${esc(c.nombre)}"></div>
        <div><label for="cColor">Color principal</label><div style="display:flex;gap:8px">
          <input type="color" id="cColor" value="${esc(c.color)}" style="width:56px;padding:2px;height:42px">
          <input id="cColorTxt" value="${esc(c.color)}" maxlength="7" style="max-width:120px"></div></div>
      </div>
      <label for="cEslogan" style="margin-top:10px">Eslogan (portada de la página)</label><input id="cEslogan" maxlength="200" value="${esc(c.eslogan)}">
      <p class="suave" style="margin:10px 0 4px">Vista previa</p>
      <div id="cPrevia" class="previa-marca"><span class="pm-logo">${c.logo_url ? `<img src="${esc(c.logo_url)}" alt="">` : '⚽'}</span><b id="cPreviaNombre">${esc(c.nombre)}</b><span class="espacio"></span><span class="pm-btn">Reservar</span></div>
      <div class="fila" style="margin-top:12px;align-items:center">
        <div style="flex:0 1 auto"><b>Logo</b><br><small class="suave">PNG con fondo transparente, cuadrado o horizontal</small></div>
        <div style="flex:0 1 auto">${subir('upLogo', c.logo_url ? 'Cambiar logo' : 'Subir logo', false)}</div>
        ${c.logo_url ? `<div style="flex:0 1 auto"><button class="sec" data-borrar="${imgs('logo')[0].id}">Quitar logo</button></div>` : ''}
      </div>
    </div>
    <div class="tarjeta"><h3>🖼️ Portada de la página de inicio</h3>
      <div class="portada-previa" style="${c.portada_url ? `background-image:url('${esc(c.portada_url)}')` : ''}"><span>${esc(c.nombre)}</span></div>
      <div class="opciones" style="margin-top:10px">${subir('upPortada', c.portada_url && imgs('portada').length ? 'Cambiar portada' : 'Subir portada', false)}
        ${imgs('portada').length ? `<button class="sec" data-borrar="${imgs('portada')[0].id}">Quitar (usar la de ejemplo)</button>` : ''}</div>
      <small class="suave">Foto horizontal (se recorta a lo ancho). Se reduce y comprime automáticamente.</small>
    </div>
    <div class="tarjeta"><h3>⚽ Fotos de las canchas</h3>
      <p class="suave">Se muestran al cliente cuando elige la cancha en la reserva (máx. 10 por cancha).</p>
      ${Object.entries(porSede).map(([sedeN, ks]) => `<h4 style="margin:14px 0 6px">${esc(sedeN)}</h4>
        ${ks.map((k) => `<div class="cancha-fotos"><div class="fila" style="align-items:center"><div><b>${esc(k.nombre)}</b> <span class="suave">· ${k.tipo === 'F5' ? 'Fútbol 5' : 'Fútbol 8'} · ${imgs('cancha', k.id).length} foto(s)</span></div>
          <div style="flex:0 1 auto">${subir('upC' + k.id, '+ Fotos')}</div></div>
          <div class="minis">${miniaturas(imgs('cancha', k.id), false)}</div></div>`).join('')}`).join('') || '<p class="suave">Crea canchas en "Sedes y usuarios".</p>'}
    </div>
    <div class="tarjeta"><h3>📷 Galería de la página de inicio</h3>
      <p class="suave">Si no subes fotos aquí, la página muestra las fotos de las canchas. Máx. 30.</p>
      <div class="minis">${miniaturas(imgs('galeria'), true)}</div>
      <div style="margin-top:10px">${subir('upGaleria', '+ Agregar fotos a la galería')}</div>
    </div>
    <div class="tarjeta"><h3>📞 Contacto y redes</h3>
      <div class="fila">
        <div><label for="cWa">WhatsApp del negocio (con indicativo)</label><input id="cWa" inputmode="tel" placeholder="573001234567" value="${esc(c.whatsapp)}"></div>
        <div><label for="cIg">Instagram</label><input id="cIg" placeholder="micancha" value="${esc(c.instagram)}"></div>
        <div><label for="cFb">Facebook</label><input id="cFb" placeholder="micancha" value="${esc(c.facebook)}"></div>
      </div>
    </div>
    <div class="tarjeta"><h3>✨ Servicios</h3>
      <label for="cServ">Uno por línea: <code>ícono | título | descripción</code></label>
      <textarea id="cServ" rows="6">${esc(servTxt)}</textarea>
    </div>
    <div class="tarjeta"><h3>⚖️ Datos legales (política de privacidad)</h3>
      <div class="fila">
        <div><label for="rdRazon">Razón social</label><input id="rdRazon" value="${esc(rd.razon_social || '')}"></div>
        <div><label for="rdNit">NIT</label><input id="rdNit" value="${esc(rd.nit || '')}"></div>
        <div><label for="rdEmail">Email para datos personales</label><input id="rdEmail" type="email" value="${esc(rd.email || '')}"></div>
      </div>
      <div class="fila" style="margin-top:8px">
        <div><label for="rdDir">Dirección</label><input id="rdDir" value="${esc(rd.direccion || '')}"></div>
        <div><label for="rdTel">Teléfono</label><input id="rdTel" value="${esc(rd.telefono || '')}"></div>
      </div>
    </div>
    <div class="barra-guardar"><div id="cMsg"></div><button id="cGuardar">💾 Guardar textos y color</button></div>
  </div>`;
  // Color: sincroniza selector y texto, y muestra la vista previa en vivo
  const previa = (col) => { $('#cPrevia').style.background = col; };
  previa(c.color);
  $('#cColor').oninput = (e) => { $('#cColorTxt').value = e.target.value; previa(e.target.value); };
  $('#cColorTxt').oninput = (e) => { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) { $('#cColor').value = e.target.value; previa(e.target.value); } };
  $('#cNombre').oninput = (e) => { $('#cPreviaNombre').textContent = e.target.value; };
  $('#cGuardar').onclick = async () => {
    const servicios = $('#cServ').value.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p[1])
      .map(([icono, titulo, texto]) => ({ icono, titulo, texto: texto || '' }));
    try {
      await api('/api/contenido', { method: 'PUT', body: {
        nombre: $('#cNombre').value, eslogan: $('#cEslogan').value, color: $('#cColorTxt').value,
        whatsapp: $('#cWa').value, instagram: $('#cIg').value, facebook: $('#cFb').value, servicios,
        responsable_datos: { razon_social: $('#rdRazon').value, nit: $('#rdNit').value, email: $('#rdEmail').value, direccion: $('#rdDir').value, telefono: $('#rdTel').value },
      } });
      await refrescarMarca();
      aviso($('#cMsg'), 'Guardado. La página de clientes ya muestra los cambios.', 'ok');
    } catch (err) { aviso($('#cMsg'), err.message); }
  };
  // Subidas de imágenes
  const manejar = (id, params, opciones) => {
    const input = $('#' + id); if (!input) return;
    input.onchange = async () => {
      const files = [...input.files]; if (!files.length) return;
      aviso($('#cMsg'), `Subiendo ${files.length} imagen(es)…`, 'info');
      try {
        for (const f of files) await subirImagen(f, params, opciones);
        await refrescarMarca(); render();
      } catch (err) { aviso($('#cMsg'), err.message); }
    };
  };
  manejar('upLogo', { tipo: 'logo' }, { max: 512, tipo: 'image/png' });
  manejar('upPortada', { tipo: 'portada' }, { max: 1920, calidad: 0.8 });
  manejar('upGaleria', { tipo: 'galeria' });
  canchas.forEach((k) => manejar('upC' + k.id, { tipo: 'cancha', cancha_id: k.id }));
  cont.querySelectorAll('[data-borrar]').forEach((b) => { b.onclick = async () => {
    if (!confirm('¿Eliminar esta imagen?')) return;
    try { await api(`/api/contenido/imagenes/${b.dataset.borrar}`, { method: 'DELETE' }); await refrescarMarca(); render(); } catch (err) { alert(err.message); }
  }; });
  cont.querySelectorAll('[data-tit]').forEach((inp) => { inp.onchange = async () => {
    try { await api(`/api/contenido/imagenes/${inp.dataset.tit}`, { method: 'PUT', body: { titulo: inp.value } }); await refrescarMarca(); } catch (err) { alert(err.message); }
  }; });
};

// ---------- Reportes / BI (admin) ----------
VISTAS.bi = async (cont) => {
  const desde = sumarDias(ui.fecha, -30);
  const ds = [['reservas', 'Reservas (sede, cancha, tipo, hora, estado, precio, cliente)'], ['ventas', 'Ventas detalle por producto (cantidad, precio, costo, margen)'],
    ['inventario', 'Inventario actual por sede (stock, mínimo, valor)'], ['movimientos', 'Movimientos de inventario (kardex)'], ['canchas', 'Catálogo de canchas'], ['historial', 'Historial de cambios de reservas (quién, qué, cuándo)'], ['ingresos', 'Ingresos unificados: productos + canchas cobradas, por método de pago']];
  const origen = location.origin;
  cont.innerHTML = `<div class="tarjeta"><h3>Descargar datos (CSV para Excel / Power BI)</h3>
    <div class="fila"><div><label for="biDesde">Desde</label><input type="date" id="biDesde" value="${desde}"></div>
      <div><label for="biHasta">Hasta</label><input type="date" id="biHasta" value="${ui.fecha}"></div></div>
    <table style="margin-top:10px">${ds.map(([k, t]) => `<tr><td><b>${k}</b><br><small class="suave">${t}</small></td>
      <td style="white-space:nowrap"><button class="chico" data-csv="${k}">⬇ CSV</button></td></tr>`).join('')}</table></div>
    <div class="tarjeta"><h3>Conectar Power BI</h3>
      <p><b>Opción A – Conexión directa a la base de datos (recomendada):</b> en Power BI Desktop → <i>Obtener datos → Base de datos PostgreSQL</i>.
      Usa el usuario de solo lectura <code>powerbi_reader</code> y selecciona las vistas del esquema <code>bi</code>
      (<code>bi.reservas</code>, <code>bi.ventas_detalle</code>, <code>bi.inventario_actual</code>, <code>bi.movimientos_inventario</code>, <code>bi.canchas</code>).</p>
      <p><b>Opción B – Conector Web (sin abrir la base de datos):</b> <i>Obtener datos → Web</i> y pega una URL como:</p>
      <p><code>${esc(origen)}/api/bi/reservas?format=csv&amp;api_key=TU_BI_API_KEY</code></p>
      <p class="suave">Datasets: ${ds.map(([k]) => `<code>${k}</code>`).join(' ')} · filtros opcionales: <code>desde</code>, <code>hasta</code> (YYYY-MM-DD), <code>sede_id</code>.
      La clave se define en la variable de entorno <code>BI_API_KEY</code> del servidor. Ver README.</p></div>`;
  cont.querySelectorAll('[data-csv]').forEach((b) => { b.onclick = async () => {
    const url = `/api/bi/${b.dataset.csv}?format=csv&desde=${$('#biDesde').value}&hasta=${$('#biHasta').value}&${qsSede()}`;
    const res = await fetch(url, { headers: { authorization: 'Bearer ' + sesion.token } });
    if (!res.ok) return alert('No se pudo descargar');
    const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = `${b.dataset.csv}.csv`; a.click();
  }; });
};

iniciar();
