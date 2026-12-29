// Copia de seguridad: mismo formato que las apps nativas (docs/formato-copia.md). Nunca incluye la clave.
import { makeZip, readZip } from './zip.js';
import * as S from './store.js';
const TYPES = { photo: 'FOTO', question: 'PREGUNTA', care: 'RIEGO', note: 'NOTA' };
const REV = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k]));
const dataToBytes = (url) => Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));
const bytesToData = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return 'data:image/jpeg;base64,' + btoa(s); };

export async function exportZip() {
  const plants = await S.plants(), entries = await S.allEntries(), files = [];
  const data = {
    version: 1, exportedAt: Date.now(),
    plants: plants.map(({ id, name, species, intervalDays, createdAt }) => ({ id, name, species: species || '', intervalDays, createdAt })),
    entries: entries.map((e) => {
      let photo = null;
      if (e.image) { photo = `photos/${e.id}.jpg`; files.push({ name: photo, data: dataToBytes(e.image) }); }
      return { id: e.id, plantId: e.plantId, type: TYPES[e.type] || 'NOTA', date: e.date, photo, question: e.question ?? null, answer: e.answer ?? null };
    }),
  };
  files.unshift({ name: 'data.json', data: new TextEncoder().encode(JSON.stringify(data, null, 1)) });
  return makeZip(files);
}

export async function importZip(buf) {
  const z = await readZip(buf), raw = z.get('data.json');
  if (!raw) throw new Error('Falta data.json: no parece una copia de Cuida Plantas.');
  const d = JSON.parse(new TextDecoder().decode(raw));
  if (!Number.isInteger(d.version) || d.version > 1) throw new Error('Esta copia es de una versión más nueva de la app.');
  const plants = d.plants.map((p) => ({ id: p.id, name: p.name, species: p.species || '', intervalDays: Math.min(60, Math.max(1, p.intervalDays || 7)), createdAt: p.createdAt }));
  const entries = d.entries.map((e) => {
    const bytes = e.photo && z.get(e.photo);
    return { id: e.id, plantId: e.plantId, type: REV[e.type] || 'note', date: e.date, image: bytes ? bytesToData(bytes) : null, question: e.question, answer: e.answer };
  });
  await S.replaceAll(plants, entries);
  return { plants: plants.length, entries: entries.length };
}
