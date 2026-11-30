// Completa la política con los datos del responsable definidos en home.json
fetch('/home.json', { cache: 'no-cache' }).then((r) => r.json()).then((cfg) => {
  const d = cfg.responsable_datos || {};
  d.razon_social = d.razon_social || cfg.nombre || '';
  document.querySelectorAll('[data-c]').forEach((el) => {
    const v = d[el.dataset.c] || '—';
    el.textContent = v;
    if (el.dataset.link === 'mailto' && d[el.dataset.c]) el.href = 'mailto:' + v;
  });
}).catch(() => {});
