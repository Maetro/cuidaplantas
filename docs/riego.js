// Riego según la estación (hemisferio norte). Igual que en las apps nativas.
export const SEASONS = {
  primavera: { factor: 1, hint: 'Riego normal.' },
  verano: { factor: 0.7, hint: 'Hace calor: se riega más a menudo.' },
  otoño: { factor: 1, hint: 'Riego normal.' },
  invierno: { factor: 1.5, hint: 'Hace frío: se riega menos.' },
};
export function seasonOf(d) {
  const m = d.getMonth() + 1;
  return m >= 3 && m <= 5 ? 'primavera' : m <= 8 && m >= 6 ? 'verano' : m >= 9 && m <= 11 ? 'otoño' : 'invierno';
}
export const effectiveInterval = (base, d) => Math.max(1, Math.round(base * SEASONS[seasonOf(d)].factor));
const day = (t) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
export function daysUntilWatering(lastWatered, base, today = new Date()) {
  const next = day(lastWatered) + effectiveInterval(base, today) * 86400000;
  return Math.round((next - day(today)) / 86400000);
}
export function label(days) {
  if (days < -1) return `Hace ${-days} días`;
  if (days === -1) return 'Desde ayer';
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Mañana';
  return `En ${days} días`;
}

/** Cantidad de agua en una medida fácil: un vaso son unos 200 ml. */
export function waterText(ml) {
  if (!ml) return '';
  const vasos = ml / 200;
  let casero;
  if (ml < 100) casero = 'un chorrito';
  else if (ml < 160) casero = 'medio vaso';
  else if (ml < 260) casero = 'un vaso';
  else if (ml < 360) casero = 'vaso y medio';
  else if (ml < 460) casero = 'dos vasos';
  else if (ml < 760) casero = ml < 560 ? 'medio litro' : `${Math.round(vasos)} vasos`;
  else if (ml < 1300) casero = 'un litro';
  else casero = `${(ml / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} litros`;
  return `${ml >= 1000 ? (ml / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' L' : ml + ' ml'} (${casero})`;
}
