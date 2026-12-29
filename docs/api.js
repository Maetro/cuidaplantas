// Cliente de la API compartida. El código de acceso y el nombre se guardan solo en este móvil.
import { API_URL } from './config.js';

export class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
const ls = (k, v) => (v === undefined ? localStorage.getItem(k) || '' : v ? localStorage.setItem(k, v) : localStorage.removeItem(k));
export const base = () => (ls('apiUrl') || API_URL).replace(/\/$/, '');
export const cfg = {
  code: (v) => ls('accessCode', v), person: (v) => ls('person', v), houseId: (v) => (v === undefined ? +ls('houseId') || 0 : ls('houseId', v ? String(v) : '')),
  apiUrl: (v) => ls('apiUrl', v),
};
export const photoUrl = (name) => (name ? `${base()}/photos/${name}` : null);

async function call(method, path, body) {
  let r;
  try {
    r = await fetch(base() + path, {
      method,
      headers: { 'x-house-code': cfg.code(), 'x-person': encodeURIComponent(cfg.person()), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new ApiError('No hay conexión con el servidor.', 0); }
  let j = null; try { j = await r.json(); } catch {}
  if (!r.ok) throw new ApiError(j?.error || `Error del servidor (${r.status}).`, r.status);
  return j;
}

export const houses = () => call('GET', '/api/houses');
export const addHouse = (name) => call('POST', '/api/houses', { name });
export const renameHouse = (id, name) => call('PATCH', `/api/houses/${id}`, { name });
export const deleteHouse = (id) => call('DELETE', `/api/houses/${id}`);
export const plants = (houseId) => call('GET', `/api/plants?house=${houseId}`);
export const addPlant = (p) => call('POST', '/api/plants', p);
export const updatePlant = (id, p) => call('PATCH', `/api/plants/${id}`, p);
export const deletePlant = (id) => call('DELETE', `/api/plants/${id}`);
export const entries = (plantId) => call('GET', `/api/plants/${plantId}/entries`);
export const addEntry = (plantId, e) => call('POST', `/api/plants/${plantId}/entries`, e);
export const deleteEntry = (id) => call('DELETE', `/api/entries/${id}`);
export const analyze = (b) => call('POST', '/api/analyze', b);
export const dump = () => call('GET', '/api/dump');
export const importHouse = (b) => call('POST', '/api/import', b);
