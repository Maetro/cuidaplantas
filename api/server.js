import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { connect, migrate, seedHouses } from './db.js';
import * as claude from './claude.js';

const TYPES = new Set(['photo', 'question', 'care', 'note']);
const PHOTO_RE = /^[a-f0-9]{32}\.jpg$/;
const MAX_JSON = 8 * 1024 * 1024, MAX_IMPORT = 90 * 1024 * 1024, MAX_PHOTO = 4 * 1024 * 1024;

const safeDecode = (s) => { try { return decodeURIComponent(s || ''); } catch { return ''; } };
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = (m) => new HttpError(400, m);

const clampMl = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? Math.min(5000, Math.max(10, n)) : null; };
const clampDays = (v) => Math.min(60, Math.max(1, parseInt(v, 10) || 7));
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const mapPlant = (r) => ({
  id: r.id, houseId: r.house_id, name: r.name, species: r.species, intervalDays: r.interval_days, waterMl: r.water_ml ?? null, createdAt: r.created_at,
  lastPhoto: r.last_photo || null, lastWatered: r.last_water_date ? { date: r.last_water_date, person: r.last_water_by || null } : null,
});
const mapEntry = (r) => ({ id: r.id, plantId: r.plant_id, type: r.type, date: r.date, photo: r.photo, question: r.question, answer: r.answer, person: r.person });

function dataUrlToJpeg(url) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(url || '');
  if (!m) throw bad('La foto debe ser JPEG.');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > MAX_PHOTO) throw new HttpError(413, 'Foto demasiado grande.');
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw bad('La foto no es un JPEG válido.');
  return buf;
}

export function createApp({ pool, photosDir, env = process.env, analyze = claude.analyze }) {
  // REQUIRE_CODE=false deja la API abierta (uso familiar); sin tocar la app, que pide el código sola si el servidor lo exige.
  const requireCode = String(env.REQUIRE_CODE ?? 'true').toLowerCase() !== 'false';
  const houseCode = Buffer.from(String(env.HOUSE_CODE || ''));
  if (requireCode && houseCode.length < 6) throw new Error('HOUSE_CODE debe tener al menos 6 caracteres.');
  const dailyLimit = +(env.DAILY_ANALYZE_LIMIT || 150);
  const origins = new Set((env.ALLOWED_ORIGIN || 'https://maetro.github.io').split(',').map((s) => s.trim()));
  const fails = new Map(); // ip → [timestamps]

  const savePhoto = async (url) => {
    const name = crypto.randomBytes(16).toString('hex') + '.jpg';
    await fs.writeFile(path.join(photosDir, name), dataUrlToJpeg(url), { flag: 'wx' });
    return name;
  };
  const rmPhoto = (name) => name && PHOTO_RE.test(name) ? fs.rm(path.join(photosDir, name), { force: true }) : null;
  const readB64 = async (name) => { try { return (await fs.readFile(path.join(photosDir, name))).toString('base64'); } catch { return null; } };

  function auth(req) {
    if (!requireCode) return str(safeDecode(req.headers['x-person']), 40) || null;
    const ip = req.headers['x-real-ip'] || req.socket.remoteAddress;
    const recent = (fails.get(ip) || []).filter((t) => Date.now() - t < 600000);
    if (recent.length >= 10) throw new HttpError(429, 'Demasiados intentos. Espera unos minutos.');
    const given = Buffer.from(String(req.headers['x-house-code'] || ''));
    const ok = given.length === houseCode.length && crypto.timingSafeEqual(given, houseCode);
    if (!ok) { recent.push(Date.now()); fails.set(ip, recent); throw new HttpError(401, 'Código de casa incorrecto.'); }
    fails.delete(ip);
    return str(safeDecode(req.headers['x-person']), 40) || null;
  }

  async function body(req, limit = MAX_JSON) {
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > limit) throw new HttpError(413, 'Petición demasiado grande.'); chunks.push(c); }
    try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw bad('JSON no válido.'); }
  }

  const plantRows = (where = '', args = []) => pool.query(`SELECT p.*,
      (SELECT photo FROM entries e WHERE e.plant_id=p.id AND e.photo IS NOT NULL ORDER BY e.date DESC, e.id DESC LIMIT 1) AS last_photo,
      (SELECT date FROM entries e WHERE e.plant_id=p.id AND e.type='care' ORDER BY e.date DESC, e.id DESC LIMIT 1) AS last_water_date,
      (SELECT person FROM entries e WHERE e.plant_id=p.id AND e.type='care' ORDER BY e.date DESC, e.id DESC LIMIT 1) AS last_water_by
      FROM plants p ${where} ORDER BY p.id`, args).then(([r]) => r);

  async function historyText(plantId) {
    const [rows] = await pool.query('SELECT type,date,question,answer FROM entries WHERE plant_id=? ORDER BY date DESC, id DESC LIMIT 6', [plantId]);
    return rows.reverse().map((e) => `- ${new Date(Number(e.date)).toLocaleDateString('es-ES')}: ${e.type === 'care' ? 'riego' : e.type === 'question' ? 'pregunta: ' + e.question : 'foto'}${e.answer ? ' → ' + e.answer.slice(0, 200) : ''}`).join('\n');
  }

  async function route(req, res, url, person) {
    const m = req.method, p = url.pathname;
    let g;
    if (m === 'GET' && p === '/api/houses') return (await pool.query('SELECT id,name,created_at FROM houses ORDER BY id'))[0].map((h) => ({ id: h.id, name: h.name, createdAt: h.created_at }));
    if (m === 'POST' && p === '/api/houses') {
      const name = str((await body(req)).name, 60); if (!name) throw bad('Falta el nombre de la casa.');
      const [r] = await pool.query('INSERT INTO houses (name,created_at) VALUES (?,?)', [name, Date.now()]);
      return { id: r.insertId, name };
    }
    if ((g = /^\/api\/houses\/(\d+)$/.exec(p))) {
      const id = +g[1];
      if (m === 'PATCH') {
        const name = str((await body(req)).name, 60); if (!name) throw bad('Falta el nombre de la casa.');
        const [r] = await pool.query('UPDATE houses SET name=? WHERE id=?', [name, id]);
        if (!r.affectedRows) throw new HttpError(404, 'No existe esa casa.');
        return { id, name };
      }
      if (m === 'DELETE') {
        const [ph] = await pool.query('SELECT e.photo FROM entries e JOIN plants p ON p.id=e.plant_id WHERE p.house_id=? AND e.photo IS NOT NULL', [id]);
        await pool.query('DELETE FROM houses WHERE id=?', [id]);
        await Promise.all(ph.map((r) => rmPhoto(r.photo)));
        return { ok: true };
      }
    }
    if (m === 'GET' && p === '/api/plants') {
      const house = +url.searchParams.get('house'); if (!house) throw bad('Falta la casa.');
      return (await plantRows('WHERE p.house_id=?', [house])).map(mapPlant);
    }
    if (m === 'POST' && p === '/api/plants') {
      const b = await body(req);
      const name = str(b.name, 80); if (!name) throw bad('Falta el nombre.');
      const [[h]] = await pool.query('SELECT id FROM houses WHERE id=?', [+b.houseId]);
      if (!h) throw new HttpError(404, 'No existe esa casa.');
      const [r] = await pool.query('INSERT INTO plants (house_id,name,species,interval_days,water_ml,created_at) VALUES (?,?,?,?,?,?)', [h.id, name, str(b.species, 120), clampDays(b.intervalDays), clampMl(b.waterMl), Date.now()]);
      return mapPlant((await plantRows('WHERE p.id=?', [r.insertId]))[0]);
    }
    if ((g = /^\/api\/plants\/(\d+)$/.exec(p))) {
      const id = +g[1];
      if (m === 'PATCH') {
        const b = await body(req);
        const name = str(b.name, 80); if (!name) throw bad('Falta el nombre.');
        const [r] = await pool.query(`UPDATE plants SET name=?, species=?, interval_days=?${'waterMl' in b ? ', water_ml=?' : ''} WHERE id=?`, ['waterMl' in b ? [name, str(b.species, 120), clampDays(b.intervalDays), clampMl(b.waterMl), id] : [name, str(b.species, 120), clampDays(b.intervalDays), id]].flat());
        if (!r.affectedRows) throw new HttpError(404, 'No existe esa planta.');
        return mapPlant((await plantRows('WHERE p.id=?', [id]))[0]);
      }
      if (m === 'DELETE') {
        const [ph] = await pool.query('SELECT photo FROM entries WHERE plant_id=? AND photo IS NOT NULL', [id]);
        await pool.query('DELETE FROM plants WHERE id=?', [id]);
        await Promise.all(ph.map((r) => rmPhoto(r.photo)));
        return { ok: true };
      }
    }
    if ((g = /^\/api\/plants\/(\d+)\/entries$/.exec(p))) {
      const id = +g[1];
      if (m === 'GET') {
        const [rows] = await pool.query('SELECT * FROM entries WHERE plant_id=? ORDER BY date DESC, id DESC', [id]);
        return rows.map(mapEntry);
      }
      if (m === 'POST') {
        const b = await body(req);
        if (!TYPES.has(b.type)) throw bad('Tipo de anotación no válido.');
        const [[pl]] = await pool.query('SELECT id FROM plants WHERE id=?', [id]);
        if (!pl) throw new HttpError(404, 'No existe esa planta.');
        const photo = b.image ? await savePhoto(b.image) : null;
        const [r] = await pool.query('INSERT INTO entries (plant_id,type,date,photo,question,answer,person) VALUES (?,?,?,?,?,?,?)',
          [id, b.type, Date.now(), photo, b.question ? str(b.question, 2000) : null, b.answer ? str(b.answer, 4000) : null, person]);
        const [[row]] = await pool.query('SELECT * FROM entries WHERE id=?', [r.insertId]);
        return mapEntry(row);
      }
    }
    if (m === 'DELETE' && (g = /^\/api\/entries\/(\d+)$/.exec(p))) {
      const [[row]] = await pool.query('SELECT photo FROM entries WHERE id=?', [+g[1]]);
      await pool.query('DELETE FROM entries WHERE id=?', [+g[1]]);
      if (row) await rmPhoto(row.photo);
      return { ok: true };
    }
    if (m === 'POST' && p === '/api/analyze') {
      const key = env.ANTHROPIC_API_KEY;
      if (!key) throw new HttpError(503, 'El servidor no tiene clave de Claude.');
      const b = await body(req);
      // Tope diario global de consultas a Claude: acota el gasto si alguien abusa de la API.
      await pool.query('INSERT INTO usage_daily (day, analyze_calls) VALUES (CURDATE(), 1) ON DUPLICATE KEY UPDATE analyze_calls = analyze_calls + 1');
      const [[u]] = await pool.query('SELECT analyze_calls FROM usage_daily WHERE day = CURDATE()');
      if (u.analyze_calls > dailyLimit) throw new HttpError(429, 'Hoy se ha llegado al límite de consultas a Claude. Mañana volverá a funcionar.');
      const photoB64 = b.image ? dataUrlToJpeg(b.image).toString('base64') : null;
      if (!b.plantId && !+b.houseId) throw bad('Falta la casa.');
      const plants = b.plantId ? await plantRows('WHERE p.id=?', [+b.plantId]) : await plantRows('WHERE p.house_id=?', [+b.houseId]);
      const candidates = await Promise.all(plants.map(async (r) => ({ id: r.id, name: r.name, species: r.species, photoB64: photoB64 && b.plantId ? null : r.last_photo ? await readB64(r.last_photo) : null, history: await historyText(r.id) })));
      if (b.plantId && !photoB64) { const c = candidates[0]; if (c && plants[0].last_photo) c.photoB64 = await readB64(plants[0].last_photo); }
      try { return await analyze({ key, photoB64, question: str(b.question, 2000), candidates, identify: !b.plantId }); }
      catch (e) { if (e instanceof claude.ClaudeError) throw new HttpError(502, e.message); throw e; }
    }
    if (m === 'GET' && p === '/api/dump') {
      const [houses] = await pool.query('SELECT * FROM houses ORDER BY id'), [plants] = await pool.query('SELECT * FROM plants ORDER BY id'), [entries] = await pool.query('SELECT * FROM entries ORDER BY id');
      return { houses: houses.map((h) => ({ id: h.id, name: h.name, createdAt: h.created_at })), plants: plants.map((r) => mapPlant(r)), entries: entries.map(mapEntry) };
    }
    if (m === 'POST' && p === '/api/import') {
      // Añade el contenido de la copia a la casa indicada (o a una casa nueva); nunca borra lo que ya hay.
      const b = await body(req, MAX_IMPORT);
      if (!Array.isArray(b.plants) || !Array.isArray(b.entries)) throw bad('Copia no válida.');
      const newPhotos = [], conn = await pool.getConnection(), ids = new Map();
      let houseId;
      try {
        await conn.beginTransaction();
        if (b.houseId) {
          const [[h]] = await conn.query('SELECT id FROM houses WHERE id=?', [+b.houseId]);
          if (!h) throw new HttpError(404, 'No existe esa casa.');
          houseId = h.id;
        } else houseId = (await conn.query('INSERT INTO houses (name,created_at) VALUES (?,?)', [str(b.houseName, 60) || 'Casa importada', Date.now()]))[0].insertId;
        for (const pl of b.plants) {
          const r = (await conn.query('INSERT INTO plants (house_id,name,species,interval_days,water_ml,created_at) VALUES (?,?,?,?,?,?)', [houseId, str(pl.name, 80) || 'Planta', str(pl.species, 120), clampDays(pl.intervalDays), clampMl(pl.waterMl), +pl.createdAt || Date.now()]))[0];
          ids.set(+pl.id, r.insertId);
        }
        for (const e of b.entries) {
          if (!ids.has(+e.plantId)) continue;
          const photo = e.image ? await savePhoto(e.image) : null; if (photo) newPhotos.push(photo);
          await conn.query('INSERT INTO entries (plant_id,type,date,photo,question,answer,person) VALUES (?,?,?,?,?,?,?)',
            [ids.get(+e.plantId), TYPES.has(e.type) ? e.type : 'note', +e.date || Date.now(), photo, e.question ? str(e.question, 2000) : null, e.answer ? str(e.answer, 4000) : null, e.person ? str(e.person, 40) : null]);
        }
        await conn.commit();
      } catch (e) { await conn.rollback(); await Promise.all(newPhotos.map(rmPhoto)); throw e; }
      finally { conn.release(); }
      return { houseId, plants: ids.size, entries: b.entries.length };
    }
    throw new HttpError(404, 'No encontrado.');
  }

  return async (req, res) => {
    const origin = req.headers.origin;
    if (origin && origins.has(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'origin');
      res.setHeader('access-control-allow-headers', 'content-type, x-house-code, x-person');
      res.setHeader('access-control-allow-methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('access-control-max-age', '86400');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    const send = (status, data) => { const s = JSON.stringify(data); res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(s); };
    try {
      const url = new URL(req.url, 'http://x');
      let g;
      if (req.method === 'GET' && url.pathname === '/healthz') return send(200, { ok: true });
      // Las fotos tienen nombre aleatorio e imposible de adivinar, para poder usarlas en <img>.
      if (req.method === 'GET' && (g = /^\/photos\/([a-f0-9]{32}\.jpg)$/.exec(url.pathname))) {
        try {
          const buf = await fs.readFile(path.join(photosDir, g[1]));
          res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable', 'cross-origin-resource-policy': 'cross-origin' });
          return res.end(buf);
        } catch { throw new HttpError(404, 'No encontrado.'); }
      }
      const person = auth(req);
      send(200, await route(req, res, url, person));
    } catch (e) {
      if (e instanceof HttpError) return send(e.status, { error: e.message });
      console.error(e); send(500, { error: 'Error del servidor.' });
    }
  };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const photosDir = process.env.PHOTOS_DIR || '/data/fotos';
  await fs.mkdir(photosDir, { recursive: true });
  const pool = connect();
  for (let i = 0; ; i++) { try { await migrate(pool); await seedHouses(pool, (process.env.SEED_HOUSES ?? 'Mallorca,Coruña,Madrid').split(',').map((n) => n.trim()).filter(Boolean)); break; } catch (e) { if (i >= 10) throw e; console.error('Esperando a la base de datos…', e.code); await new Promise((r) => setTimeout(r, 3000)); } }
  http.createServer(createApp({ pool, photosDir })).listen(+(process.env.PORT || 4330), '0.0.0.0', () => console.log('API de plantas lista'));
}
