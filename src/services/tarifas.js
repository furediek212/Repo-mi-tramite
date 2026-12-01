// Tarifas por franja horaria y día de la semana.
//
// Reglas:
// - Las franjas se definen por sede y tipo de cancha (F5/F8): días (1=lunes … 7=domingo), desde, hasta y precio por hora.
// - Si una sede tiene franjas para un tipo de cancha, SOLO se puede reservar dentro de ellas (definen el horario
//   de atención de ese día) y cada media hora se cobra al precio de su franja.
// - Si no tiene franjas, se usa el horario general de la sede y el precio por hora de la cancha (comportamiento original).
const { HttpError } = require('../util');

const NOMBRES_DIAS = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

/** Día ISO de una fecha 'YYYY-MM-DD': 1=lunes … 7=domingo */
function diaSemana(fecha) {
  const d = new Date(fecha + 'T12:00:00Z').getUTCDay();
  return d === 0 ? 7 : d;
}

async function franjasDe(client, sedeId, tipo) {
  const { rows } = await client.query(
    'SELECT * FROM tarifas WHERE sede_id = $1 AND tipo = $2 ORDER BY min_inicio', [sedeId, tipo]
  );
  return rows.map((r) => ({ ...r, dias: r.dias.map(Number) }));
}

/** Precio por hora del bloque de 30 min que empieza en el minuto m del día dia (null = cerrado). */
function precioBloque(franjas, dia, m, precioBase) {
  if (!franjas.length) return precioBase;
  const f = franjas.find((x) => x.dias.includes(dia) && x.min_inicio <= m && m < x.min_fin);
  return f ? Number(f.precio_hora) : null;
}

/**
 * Precio total de una reserva de minIni a minFin (minutos del día) en la fecha dada.
 * Lanza 400 si algún tramo cae fuera de las franjas.
 */
function cotizar(franjas, fecha, minIni, minFin, precioBase) {
  const dia = diaSemana(fecha);
  let total = 0;
  for (let m = minIni; m < minFin; m += 30) {
    const p = precioBloque(franjas, dia, m, precioBase);
    if (p === null) throw new HttpError(400, 'Ese horario no está disponible para este tipo de cancha ese día (fuera de las franjas de atención)');
    total += p / 2;
  }
  return Math.round(total * 100) / 100;
}

const aMin = (h) => {
  const m = /^(\d{2}):(\d{2})$/.exec(String(h || ''));
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
};
const aHora = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Texto legible de los días: [1,2,3,4,5] -> "Lun–Vie", [6,7] -> "Sáb–Dom", [1,3,5] -> "Lun, Mié, Vie" */
function textoDias(dias) {
  const d = [...dias].map(Number).sort((a, b) => a - b);
  if (d.length === 7) return 'Todos los días';
  const consecutivos = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  if (consecutivos && d.length >= 2) return `${NOMBRES_DIAS[d[0]]}–${NOMBRES_DIAS[d[d.length - 1]]}`;
  return d.map((x) => NOMBRES_DIAS[x]).join(', ');
}

const presentar = (t) => ({
  id: t.id, sede_id: t.sede_id, tipo: t.tipo, nombre: t.nombre, dias: t.dias.map(Number),
  dias_texto: textoDias(t.dias), desde: aHora(t.min_inicio), hasta: aHora(t.min_fin), precio_hora: Number(t.precio_hora),
});

module.exports = { diaSemana, franjasDe, precioBloque, cotizar, aMin, aHora, textoDias, presentar, NOMBRES_DIAS };
