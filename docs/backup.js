// Copia de seguridad de UNA casa, mismo formato que las apps nativas (docs/formato-copia.md). Sin claves.
import { makeZip, readZip } from './zip.js';
import * as A from './api.js';
const TYPES = { photo: 'FOTO', question: 'PREGUNTA', care: 'RIEGO', note: 'NOTA' };
const REV = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k]));
const bytesToData = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return 'data:image/jpeg;base64,' + btoa(s); };

export async function exportZip(houseId) {
  const d = await A.dump();
  const plants = d.plants.filter((p) => p.houseId === houseId), ids = new Set(plants.map((p) => p.id));
  const files = [];
  const entries = [];
  for (const e of d.entries.filter((e) => ids.has(e.plantId))) {
    let photo = null;
    if (e.photo) {
      const r = await fetch(A.photoUrl(e.photo));
      if (r.ok) { photo = `photos/${e.photo}`; files.push({ name: photo, data: new Uint8Array(await r.arrayBuffer()) }); }
    }
    entries.push({ id: e.id, plantId: e.plantId, type: TYPES[e.type] || 'NOTA', date: e.date, photo, question: e.question ?? null, answer: e.answer ?? null });
  }
  const data = { version: 1, exportedAt: Date.now(), // waterMl (agua por riego en ml) es opcional: las apps nativas lo ignoran.
    plants: plants.map(({ id, name, species, intervalDays, waterMl, createdAt }) => ({ id, name, species: species || '', intervalDays, ...(waterMl ? { waterMl } : {}), createdAt })), entries };
  files.unshift({ name: 'data.json', data: new TextEncoder().encode(JSON.stringify(data, null, 1)) });
  return makeZip(files);
}

/** Añade el contenido de la copia a la casa indicada. No borra nada. */
export async function importZip(buf, houseId) {
  const z = await readZip(buf), raw = z.get('data.json');
  if (!raw) throw new Error('Falta data.json: no parece una copia de Cuida Plantas.');
  const d = JSON.parse(new TextDecoder().decode(raw));
  if (!Number.isInteger(d.version) || d.version > 1) throw new Error('Esta copia es de una versión más nueva de la app.');
  const entries = d.entries.map((e) => {
    const bytes = e.photo && z.get(e.photo);
    return { plantId: e.plantId, type: REV[e.type] || 'note', date: e.date, image: bytes ? bytesToData(bytes) : null, question: e.question, answer: e.answer };
  });
  return A.importHouse({ houseId, plants: d.plants, entries });
}
