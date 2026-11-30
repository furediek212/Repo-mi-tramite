// Página de inicio: contenido desde home.json + sedes desde la API
let cfg = {}, fotos = [], idx = 0;

async function iniciar() {
  try { cfg = await (await fetch('/home.json', { cache: 'no-cache' })).json(); } catch { cfg = {}; }
  const nombre = cfg.nombre || 'Canchas de fútbol';
  document.title = `${nombre} · Reserva tu cancha`;
  $('#marca').textContent = '⚽ ' + nombre;
  $('#pieNombre').textContent = nombre;
  if (cfg.eslogan) $('#eslogan').textContent = cfg.eslogan;
  if (cfg.portada) $('#hero').style.backgroundImage = `url("${encodeURI(cfg.portada)}")`;

  fotos = Array.isArray(cfg.galeria) ? cfg.galeria : [];
  $('#galeria').classList.toggle('oculto', !fotos.length);
  $('#fotos').innerHTML = fotos.map((f, i) => `<figure data-i="${i}"><img src="${esc(f.foto)}" alt="${esc(f.titulo || 'Foto de la cancha')}" loading="lazy">
    ${f.titulo ? `<figcaption>${esc(f.titulo)}</figcaption>` : ''}</figure>`).join('');

  const serv = Array.isArray(cfg.servicios) ? cfg.servicios : [];
  $('#servicios').classList.toggle('oculto', !serv.length);
  $('#listaServicios').innerHTML = serv.map((s) => `<div class="servicio"><div class="ic">${esc(s.icono || '⚽')}</div>
    <h3>${esc(s.titulo)}</h3><p>${esc(s.texto || '')}</p></div>`).join('');

  const tel = String(cfg.whatsapp || '').replace(/\D/g, '');
  if (tel) { $('#wa').href = `https://wa.me/${tel}?text=${encodeURIComponent('Hola, quiero información sobre las canchas')}`; $('#wa').classList.remove('oculto'); $('#waMini').href = $('#wa').href; $('#waMini').classList.remove('oculto'); }
  const redes = [];
  if (tel) redes.push(`<a target="_blank" rel="noopener" href="https://wa.me/${tel}">WhatsApp</a>`);
  if (cfg.instagram) redes.push(`<a target="_blank" rel="noopener" href="https://instagram.com/${encodeURIComponent(cfg.instagram.replace('@', ''))}">Instagram</a>`);
  if (cfg.facebook) redes.push(`<a target="_blank" rel="noopener" href="https://facebook.com/${encodeURIComponent(cfg.facebook)}">Facebook</a>`);
  $('#redes').innerHTML = redes.join(' · ');

  try {
    const { sedes } = await api('/api/public/sedes');
    $('#listaSedes').innerHTML = sedes.map((s) => {
      const desde = (t) => { const p = s.canchas.filter((c) => c.tipo === t).map((c) => c.precio_hora); return p.length ? Math.min(...p) : null; };
      const f5 = desde('F5'), f8 = desde('F8');
      return `<div class="sede"><h3>${esc(s.nombre)}</h3>
        ${s.direccion ? `<div>📍 <a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.direccion)}">${esc(s.direccion)}</a></div>` : ''}
        <div>🕒 Todos los días de ${s.hora_apertura}:00 a ${s.hora_cierre}:00</div>
        ${s.telefono ? `<div>📞 <a href="tel:${esc(s.telefono)}">${esc(s.telefono)}</a></div>` : ''}
        <div class="precios">${f5 !== null ? `<span class="precio">Fútbol 5 desde ${dinero(f5)}/h</span>` : ''}${f8 !== null ? `<span class="precio">Fútbol 8 desde ${dinero(f8)}/h</span>` : ''}</div>
        <a class="btn" href="/reservar?sede=${s.id}">Reservar en esta sede</a></div>`;
    }).join('') || '<p class="suave">Pronto publicaremos nuestras sedes.</p>';
    $('#pieSedes').innerHTML = sedes.map((s) => `${esc(s.nombre)}${s.direccion ? ' · ' + esc(s.direccion) : ''}`).join('<br>');
  } catch { $('#listaSedes').innerHTML = '<p class="suave">No pudimos cargar las sedes. Intenta de nuevo.</p>'; }
}

// Visor de fotos
function verFoto(i) { idx = (i + fotos.length) % fotos.length; $('#vImg').src = fotos[idx].foto; $('#vImg').alt = fotos[idx].titulo || ''; $('#vTxt').textContent = fotos[idx].titulo || ''; $('#visor').classList.remove('oculto'); }
$('#fotos').onclick = (e) => { const f = e.target.closest('figure'); if (f) verFoto(Number(f.dataset.i)); };
$('#vCerrar').onclick = () => $('#visor').classList.add('oculto');
$('#vAnt').onclick = () => verFoto(idx - 1);
$('#vSig').onclick = () => verFoto(idx + 1);
$('#visor').onclick = (e) => { if (e.target.id === 'visor') $('#visor').classList.add('oculto'); };
document.addEventListener('keydown', (e) => {
  if ($('#visor').classList.contains('oculto')) return;
  if (e.key === 'Escape') $('#visor').classList.add('oculto');
  if (e.key === 'ArrowLeft') verFoto(idx - 1);
  if (e.key === 'ArrowRight') verFoto(idx + 1);
});

let toqueX = null;
$('#visor').addEventListener('touchstart', (e) => { toqueX = e.touches[0].clientX; }, { passive: true });
$('#visor').addEventListener('touchend', (e) => {
  if (toqueX === null) return; const dx = e.changedTouches[0].clientX - toqueX; toqueX = null;
  if (Math.abs(dx) > 50) verFoto(idx + (dx < 0 ? 1 : -1));
});

iniciar();
