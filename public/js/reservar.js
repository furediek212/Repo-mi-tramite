// Página pública de reservas
const st = { sedes: [], sede: null, tipo: '', cancha: null, fecha: null, duracion: 1, hora: null, bloques: [] };

async function cargar() {
  const data = await api('/api/public/sedes');
  st.sedes = data.sedes;
  st.fecha = data.hoy;
  $('#fecha').value = data.hoy; $('#fecha').min = data.hoy; $('#fecha').max = sumarDias(data.hoy, 60);
  $('#sede').innerHTML = st.sedes.map((s) => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('');
  $('#duraciones').innerHTML = data.duraciones.map((d) =>
    `<button class="opcion ${d === 1 ? 'sel' : ''}" data-d="${d}">${d === 1 ? '1 hora' : String(d).replace('.5', ' ½') + ' h'}</button>`).join('');
  const pedida = Number(new URLSearchParams(location.search).get('sede'));
  const inicial = st.sedes.find((s) => s.id === pedida)?.id ?? st.sedes[0]?.id;
  $('#sede').value = inicial;
  elegirSede(inicial);
}

function elegirSede(id) {
  st.sede = st.sedes.find((s) => s.id === Number(id));
  if (!st.sede) { $('#canchas').innerHTML = '<p class="suave">No hay sedes disponibles.</p>'; return; }
  $('#infoSede').textContent = `${st.sede.direccion || ''}  ·  Horario ${st.sede.hora_apertura}:00 – ${st.sede.hora_cierre}:00  ·  Tel. ${st.sede.telefono || '-'}`;
  st.cancha = null;
  pintarCanchas();
}

function pintarCanchas() {
  const lista = st.sede.canchas.filter((c) => !st.tipo || c.tipo === st.tipo);
  $('#canchas').innerHTML = lista.length ? lista.map((c) =>
    `<button class="opcion ${st.cancha?.id === c.id ? 'sel' : ''}" data-id="${c.id}">${esc(c.nombre)} · ${c.tipo === 'F5' ? 'Fútbol 5' : 'Fútbol 8'} · ${dinero(c.precio_hora)}/h</button>`
  ).join('') : '<p class="suave">No hay canchas de este tipo en la sede.</p>';
  if (!lista.find((c) => c.id === st.cancha?.id)) st.cancha = null;
  cargarSlots();
}

async function cargarSlots() {
  st.hora = null; actualizarResumen();
  if (!st.cancha) { $('#slots').innerHTML = '<p class="suave">Elige una cancha para ver los horarios.</p>'; $('#tituloDia').textContent = ''; return; }
  $('#tituloDia').textContent = `Horarios disponibles para ${fechaLarga(st.fecha)}`;
  const d = await api(`/api/public/disponibilidad?cancha_id=${st.cancha.id}&fecha=${st.fecha}`);
  st.bloques = d.bloques;
  pintarSlots();
}

function libre(hora) {
  const i = st.bloques.findIndex((b) => b.hora === hora);
  const n = st.duracion * 2;
  if (i < 0 || i + n > st.bloques.length) return false;
  return st.bloques.slice(i, i + n).every((b) => !b.ocupado && !b.pasado);
}

function pintarSlots() {
  const html = st.bloques.map((b) =>
    `<button class="slot ${st.hora === b.hora ? 'sel' : ''}" data-h="${b.hora}" ${libre(b.hora) ? '' : 'disabled'}>${b.hora}</button>`).join('');
  $('#slots').innerHTML = html || '<p class="suave">Sin horarios.</p>';
  if (!st.bloques.some((b) => libre(b.hora))) $('#slots').insertAdjacentHTML('beforeend', '<p class="suave" style="grid-column:1/-1">No quedan horarios libres este día. Prueba otra fecha o cancha.</p>');
}

function actualizarResumen() {
  const ok = st.cancha && st.hora;
  $('#btnReservar').disabled = !ok;
  $('#resumen').innerHTML = ok
    ? `<b>${esc(st.sede.nombre)}</b> · ${esc(st.cancha.nombre)} (${st.cancha.tipo}) · ${fechaLarga(st.fecha)} · ${st.hora} · ${st.duracion} h · <b>Total ${dinero(st.cancha.precio_hora * st.duracion)}</b>`
    : 'Selecciona una cancha y una hora.';
}

$('#sede').onchange = (e) => elegirSede(e.target.value);
$('#tipos').onclick = (e) => { const b = e.target.closest('button'); if (!b) return;
  st.tipo = b.dataset.tipo; $('#tipos').querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b)); pintarCanchas(); };
$('#canchas').onclick = (e) => { const b = e.target.closest('button'); if (!b) return;
  st.cancha = st.sede.canchas.find((c) => c.id === Number(b.dataset.id)); pintarCanchas(); };
$('#duraciones').onclick = (e) => { const b = e.target.closest('button'); if (!b) return;
  st.duracion = Number(b.dataset.d); $('#duraciones').querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
  st.hora = null; pintarSlots(); actualizarResumen(); };
$('#fecha').onchange = (e) => { if (e.target.value) { st.fecha = e.target.value; cargarSlots(); } };
$('#slots').onclick = (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return;
  st.hora = b.dataset.h; pintarSlots(); actualizarResumen();
  // En celular, llevar al cliente directo a sus datos para terminar la reserva
  if (window.matchMedia('(max-width: 700px)').matches) $('#resumen').scrollIntoView({ behavior: 'smooth', block: 'start' }); };

$('#form').onsubmit = async (e) => {
  e.preventDefault();
  $('#btnReservar').disabled = true; aviso($('#msg'), '');
  try {
    const r = await api('/api/public/reservas', { method: 'POST', body: {
      cancha_id: st.cancha.id, fecha: st.fecha, hora: st.hora, duracion: st.duracion,
      nombre: $('#nombre').value, telefono: $('#telefono').value, email: $('#email').value, acepta_datos: $('#aceptaDatos').checked } });
    st.reserva = r; st.telefono = $('#telefono').value;
    if (r.requiere_verificacion) mostrarVerificacion(r); else mostrarExito(r);
  } catch (err) {
    aviso($('#msg'), err.message);
    if (err.status === 409) cargarSlots();
    $('#btnReservar').disabled = false;
  }
};

function mostrarExito(r) {
  for (const id of ['#flujo', '#verificar']) $(id).classList.add('oculto');
  $('#exito').classList.remove('oculto');
  $('#codigo').textContent = r.codigo;
  $('#detalleExito').innerHTML = `${esc(r.sede)} · ${esc(r.cancha)}<br>${fechaLarga(r.inicio)} de ${hora(r.inicio)} a ${hora(r.fin)} · ${dinero(r.precio)}<br>
    Estado: ${estadoTag(r.estado)}${r.estado === 'pendiente' ? '<br><span class="suave">La sede confirmará tu reserva y te avisaremos por WhatsApp.</span>' : ''}`;
  clearInterval(st.reloj);
  window.scrollTo(0, 0);
}

// ---- Verificación por WhatsApp ----
function mostrarVerificacion(r) {
  $('#flujo').classList.add('oculto'); $('#verificar').classList.remove('oculto');
  $('#vTel').textContent = r.telefono_oculto;
  $('#vResumen').textContent = `${r.sede} · ${r.cancha} · ${fechaLarga(r.inicio)} · ${hora(r.inicio)}–${hora(r.fin)} · ${dinero(r.precio)}`;
  $('#vPrueba').textContent = r.codigo_prueba ? `Modo de prueba (WhatsApp sin configurar): el código es ${r.codigo_prueba}` : '';
  aviso($('#vMsg'), '');
  $('#otp').value = ''; $('#btnVerificar').disabled = false;
  iniciarReloj(r.expira_en);
  window.scrollTo(0, 0);
  setTimeout(() => $('#otp').focus(), 100);
}

function iniciarReloj(expiraISO) {
  clearInterval(st.reloj);
  const fin = Date.now() + Math.max(0, new Date(expiraISO).getTime() - Date.now());
  const inicioReenvio = Date.now();
  const tic = () => {
    const seg = Math.max(0, Math.round((fin - Date.now()) / 1000));
    $('#vReloj').textContent = `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`;
    const espera = 60 - Math.round((Date.now() - inicioReenvio) / 1000);
    $('#btnReenviar').disabled = espera > 0 || seg === 0;
    $('#btnReenviar').textContent = espera > 0 ? `Reenviar código (${espera}s)` : 'Reenviar código';
    if (seg === 0) {
      clearInterval(st.reloj);
      aviso($('#vMsg'), 'Se acabó el tiempo y el horario se liberó. Puedes volver a reservar.');
      $('#btnVerificar').disabled = true;
    }
  };
  tic(); st.reloj = setInterval(tic, 1000);
}

$('#otp').oninput = (e) => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6);
  if (e.target.value.length === 6) $('#formOtp').requestSubmit(); // al pegar o autocompletar el código
};
$('#formOtp').onsubmit = async (e) => {
  e.preventDefault();
  if ($('#btnVerificar').disabled) return;
  $('#btnVerificar').disabled = true; aviso($('#vMsg'), '');
  try {
    const r = await api(`/api/public/reservas/${st.reserva.codigo}/verificar`, { method: 'POST', body: { telefono: st.telefono, otp: $('#otp').value } });
    mostrarExito({ ...st.reserva, ...r });
  } catch (err) {
    aviso($('#vMsg'), err.message);
    if (err.status === 410 || err.status === 429) { clearInterval(st.reloj); $('#btnReenviar').disabled = true; return; }
    $('#btnVerificar').disabled = false; $('#otp').select();
  }
};
$('#btnReenviar').onclick = async () => {
  $('#btnReenviar').disabled = true;
  try {
    const r = await api(`/api/public/reservas/${st.reserva.codigo}/reenviar`, { method: 'POST', body: { telefono: st.telefono } });
    Object.assign(st.reserva, r);
    mostrarVerificacion(st.reserva);
    aviso($('#vMsg'), 'Te enviamos un código nuevo.', 'ok');
  } catch (err) { aviso($('#vMsg'), err.message); }
};
$('#btnCambiarTel').onclick = async () => {
  // Libera el horario apartado con el número equivocado y vuelve al formulario con la misma selección.
  clearInterval(st.reloj);
  try { await api(`/api/public/reservas/${st.reserva.codigo}/cancelar`, { method: 'POST', body: { telefono: st.telefono } }); } catch { /* ya expiró */ }
  $('#verificar').classList.add('oculto'); $('#flujo').classList.remove('oculto');
  $('#btnReservar').disabled = false;
  $('#telefono').focus(); $('#telefono').select();
};

// Consultar / cancelar
$('#btnMiReserva').onclick = () => { $('#modalMiReserva').classList.remove('oculto'); $('#mrResultado').innerHTML = ''; $('#mrCancelar').classList.add('oculto'); };
$('#mrBuscar').onclick = async () => {
  try {
    const r = await api(`/api/public/reservas/${encodeURIComponent($('#mrCodigo').value.trim())}?telefono=${encodeURIComponent($('#mrTel').value)}`);
    $('#mrResultado').innerHTML = `<div class="aviso info">${esc(r.sede)} · ${esc(r.cancha)} (${r.tipo_cancha})<br>${fechaLarga(r.inicio)} · ${hora(r.inicio)}–${hora(r.fin)} · ${dinero(r.precio)}<br>${estadoTag(r.estado)}</div>`;
    $('#mrCancelar').classList.toggle('oculto', !['pendiente', 'confirmada'].includes(r.estado));
  } catch (err) { aviso($('#mrResultado'), err.message); $('#mrCancelar').classList.add('oculto'); }
};
$('#mrCancelar').onclick = async () => {
  if (!confirm('¿Seguro que quieres cancelar la reserva?')) return;
  try {
    await api(`/api/public/reservas/${encodeURIComponent($('#mrCodigo').value.trim())}/cancelar`, { method: 'POST', body: { telefono: $('#mrTel').value } });
    aviso($('#mrResultado'), 'Reserva cancelada.', 'ok'); $('#mrCancelar').classList.add('oculto');
  } catch (err) { aviso($('#mrResultado'), err.message); }
};

cargar().catch((e) => aviso($('#msg'), e.message));

$('#btnOtra').onclick = () => location.reload();
$('#mrCerrar').onclick = () => $('#modalMiReserva').classList.add('oculto');
