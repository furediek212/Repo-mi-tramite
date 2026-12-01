// Aplica la marca configurada en el panel (color principal, logo y nombre) en todas las páginas.
// Se carga en <head>: usa la última configuración guardada en el navegador para que no haya parpadeo
// y luego la actualiza desde el servidor.
(function () {
  const hex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  const mezclar = (c, con, t) => '#' + [1, 3, 5].map((i) => {
    const a = parseInt(c.slice(i, i + 2), 16); const b = parseInt(con.slice(i, i + 2), 16);
    return hex(a + (b - a) * t);
  }).join('');

  function aplicarColor(color) {
    if (!/^#[0-9a-f]{6}$/i.test(color || '')) return;
    const r = document.documentElement.style;
    r.setProperty('--verde', color);
    r.setProperty('--verde-osc', mezclar(color, '#000000', 0.25));
    r.setProperty('--verde-claro', mezclar(color, '#ffffff', 0.86));
    r.setProperty('--marca-profundo', mezclar(color, '#000000', 0.55));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mezclar(color, '#000000', 0.25));
  }

  function aplicarMarca(c) {
    document.querySelectorAll('[data-logo]').forEach((el) => {
      el.textContent = '';
      if (c.logo_url) {
        const img = document.createElement('img');
        img.src = c.logo_url; img.alt = c.nombre || 'Logo'; img.className = 'logo-marca';
        el.appendChild(img);
      } else el.textContent = '⚽';
    });
    document.querySelectorAll('[data-nombre]').forEach((el) => { el.textContent = c.nombre || el.textContent; });
    if (c.logo_url) {
      document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((l) => { l.href = c.logo_url; });
    }
  }

  function aplicar(c) {
    if (!c) return;
    window.CONTENIDO = c;
    aplicarColor(c.color);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => aplicarMarca(c), { once: true });
    else aplicarMarca(c);
    document.dispatchEvent(new CustomEvent('contenido', { detail: c }));
  }

  let guardado = null;
  try { guardado = JSON.parse(localStorage.getItem('contenido') || 'null'); } catch { /* sin almacenamiento */ }
  aplicar(guardado);
  window.CONTENIDO_LISTO = fetch('/api/public/contenido', { cache: 'no-cache' })
    .then((r) => r.json())
    .then((c) => { try { localStorage.setItem('contenido', JSON.stringify(c)); } catch { /* */ } aplicar(c); return c; })
    .catch(() => guardado || {});
  window.aplicarContenido = (c) => { try { localStorage.setItem('contenido', JSON.stringify(c)); } catch { /* */ } aplicar(c); };
})();
