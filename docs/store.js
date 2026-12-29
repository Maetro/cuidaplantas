// Almacenamiento local (IndexedDB). Los datos solo viven en este dispositivo.
let dbp;
function db() {
  return dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('cuidaplantas', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('plants', { keyPath: 'id', autoIncrement: true });
      d.createObjectStore('entries', { keyPath: 'id', autoIncrement: true }).createIndex('plantId', 'plantId');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const wrap = (rq) => new Promise((res, rej) => { rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
async function st(name, mode = 'readonly') { return (await db()).transaction(name, mode).objectStore(name); }

export const plants = async () => wrap((await st('plants')).getAll());
export const getPlant = async (id) => wrap((await st('plants')).get(id));
export const putPlant = async (p) => wrap((await st('plants', 'readwrite')).put(p));
export const entriesOf = async (plantId) =>
  (await wrap((await st('entries')).index('plantId').getAll(plantId))).sort((a, b) => b.date - a.date);
export const addEntry = async (e) => wrap((await st('entries', 'readwrite')).add(e));
export const allEntries = async () => wrap((await st('entries')).getAll());
export const deleteEntry = async (id) => wrap((await st('entries', 'readwrite')).delete(id));
export async function deletePlant(id) {
  for (const e of await entriesOf(id)) await deleteEntry(e.id);
  await wrap((await st('plants', 'readwrite')).delete(id));
}
export async function replaceAll(pl, en) {
  const d = await db();
  const tx = d.transaction(['plants', 'entries'], 'readwrite');
  tx.objectStore('plants').clear();
  tx.objectStore('entries').clear();
  pl.forEach((p) => tx.objectStore('plants').put(p));
  en.forEach((e) => tx.objectStore('entries').put(e));
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
export const getKey = () => localStorage.getItem('claudeKey') || '';
export const setKey = (k) => (k ? localStorage.setItem('claudeKey', k) : localStorage.removeItem('claudeKey'));
export const persist = () => navigator.storage?.persist?.();
