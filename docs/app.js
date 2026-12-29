import * as S from './store.js';
import * as R from './riego.js';
import * as C from './claude.js';
import { exportZip, importZip } from './backup.js';

const $ = (id) => document.getElementById(id);
const view = $('view'), dlg = $('dlg');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (t) => new Date(t).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500); }
function busy(on, msg) { $('busy').hidden = !on; if (msg) $('busyText').textContent = msg; }

/** Diálogo sencillo. buttons: [{label, value, cls}] → devuelve value (o formulario si hay campos). */
function ask({ title, body = '', fields = '', buttons }) {
  return new Promise((res) => {
    dlg.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${body}${fields}<div class="row">${buttons
      .map((b, i) => `<button class="btn ${b.cls || ''}" value="${i}" ${b.cancel ? 'formnovalidate' : ''}>${esc(b.label)}</button>`).join('')}</div></form>`;
    dlg.onclose = () => {
      const b = buttons[+dlg.returnValue];
      res(b ? { value: b.value, form: Object.fromEntries(new FormData(dlg.querySelector('form'))) } : { value: null, form: {} });
    };
    dlg.returnValue = '';
    dlg.showModal();
  });
}
const info = (title, text) => ask({ title, body: `<p>${esc(text)}</p>`, buttons: [{ label: 'Vale', value: true, cls: 'primary' }] });

function pickPhoto() {
  return new Promise((res) => {
    const f = $('file'); f.value = '';
    f.onchange = async () => { const file = f.files[0]; res(file ? await C.shrink(file) : null); };
    f.oncancel = () => res(null);
    f.click();
  });
}

async function lastPhoto(plantId) { return (await S.entriesOf(plantId)).find((e) => e.image)?.image || null; }
async function historyText(plantId) {
  return (await S.entriesOf(plantId)).slice(0, 6).reverse()
    .map((e) => `- ${fmt(e.date)}: ${e.type === 'care' ? 'riego' : e.type === 'question' ? 'pregunta: ' + e.question : 'foto'}${e.answer ? ' → ' + e.answer.slice(0, 200) : ''}`).join('\n');
}
const lastWatered = (p, entries) => entries.find((e) => e.type === 'care')?.date ?? p.createdAt;

function needKey() {
  const k = S.getKey();
  if (!k) info('Falta la clave de Claude', 'Para que Claude mire las fotos, pega tu clave en Ajustes (⚙︎).').then(() => (location.hash = '#/ajustes'));
  return k;
}

// ---------- Pantalla principal ----------
async function home() {
  setBar('Mis plantas', false);
  const plants = await S.plants();
  const cards = [];
  for (const p of plants) {
    const es = await S.entriesOf(p.id);
    const d = R.daysUntilWatering(lastWatered(p, es), p.intervalDays);
    cards.push({ p, photo: es.find((e) => e.image)?.image, d });
  }
  cards.sort((a, b) => a.d - b.d);
  const due = cards.filter((c) => c.d <= 0).length;
  navigator.setAppBadge?.(due || 0).catch?.(() => {});
  const season = R.seasonOf(new Date());
  view.innerHTML = cards.length
    ? `<p class="note">Ahora es ${season}. ${R.SEASONS[season].hint}</p>${due ? `<p><b>💧 ${due === 1 ? 'Hay 1 planta' : `Hay ${due} plantas`} para regar.</b></p>` : ''}
       <div class="grid">${cards.map(({ p, photo, d }) => `<button class="card plant" data-id="${p.id}">
         <div class="ph" ${photo ? `style="background-image:url(${photo})"` : ''}>${photo ? '' : '🪴'}</div>
         <div class="info"><b>${esc(p.name)}</b><span class="badge ${d <= 0 ? 'due' : d <= 1 ? 'soon' : ''}">💧 ${R.label(d)}</span></div></button>`).join('')}</div>`
    : `<div class="empty"><div class="big">🪴</div><p>Aún no tienes plantas.<br>Hazle una foto a la primera con el botón verde.</p></div>`;
  view.insertAdjacentHTML('beforeend', `<button class="fab" id="add">📷 Foto de planta</button>`);
  view.querySelectorAll('.plant').forEach((b) => (b.onclick = () => (location.hash = `#/p/${b.dataset.id}`)));
  $('add').onclick = addFromPhoto;
  maybeNotify(due);
}

async function maybeNotify(due) {
  if (!due || localStorage.getItem('notif') !== '1' || Notification?.permission !== 'granted') return;
  if (localStorage.getItem('notifDay') === new Date().toDateString()) return;
  localStorage.setItem('notifDay', new Date().toDateString());
  const reg = await navigator.serviceWorker?.ready;
  reg?.showNotification('Cuida Plantas', { body: due === 1 ? 'Hay 1 planta para regar hoy.' : `Hay ${due} plantas para regar hoy.`, icon: 'icons/icon-192.png' });
}

async function addFromPhoto() {
  const photo = await pickPhoto();
  if (!photo) return;
  const plants = await S.plants();
  const key = S.getKey();
  let a = null;
  if (key) {
    busy(true, 'Claude está mirando la foto…');
    try {
      const candidates = await Promise.all(plants.map(async (p) => ({ ...p, photo: await lastPhoto(p.id), history: await historyText(p.id) })));
      a = await C.analyze({ key, photo, question: '', candidates, identify: true });
    } catch (e) { busy(false); await info('No se pudo consultar', e.message); }
    busy(false);
  } else if (!plants.length) toast('Sin clave de Claude no puedo reconocer la planta; ponle tú el nombre.');
  if (a && !a.isPlant) return info('No veo ninguna planta', a.answer || 'Prueba con otra foto más cerca de la planta.');
  const match = a?.plantId != null && plants.find((p) => p.id === a.plantId);
  if (match) {
    await S.addEntry({ plantId: match.id, type: 'photo', date: Date.now(), image: photo, answer: a.answer || null, question: null });
    toast(`Es tu «${match.name}».`);
    location.hash = `#/p/${match.id}`;
    return;
  }
  const q = await ask({
    title: plants.length && a ? 'No parece ninguna de tus plantas' : 'Planta nueva',
    body: `<p>${a ? esc(a.answer) : ''}</p><p><b>¿Es una planta nueva?</b></p>`,
    fields: `<label>Nombre<input type="text" name="name" value="${esc(a?.suggestedName || '')}" required></label>
             <label>Especie (opcional)<input type="text" name="species" value="${esc(a?.species || '')}"></label>
             <label>Regar cada (días, en primavera u otoño)<input type="number" name="days" min="1" max="60" value="${a?.intervalDays || 7}"></label>`,
    buttons: [{ label: 'No', value: false, cancel: true }, { label: 'Sí, añadir', value: true, cls: 'primary' }],
  });
  if (!q.value || !q.form.name?.trim()) return;
  const id = await S.putPlant({ name: q.form.name.trim(), species: q.form.species.trim(), intervalDays: clampDays(q.form.days), createdAt: Date.now() });
  await S.addEntry({ plantId: id, type: 'photo', date: Date.now(), image: photo, answer: a?.answer || null, question: null });
  S.persist();
  location.hash = `#/p/${id}`;
}
const clampDays = (v) => Math.min(60, Math.max(1, parseInt(v, 10) || 7));

// ---------- Ficha de planta ----------
async function plantPage(id) {
  const p = await S.getPlant(id);
  if (!p) return (location.hash = '#/');
  setBar(p.name, true);
  const es = await S.entriesOf(id);
  const d = R.daysUntilWatering(lastWatered(p, es), p.intervalDays);
  const photo = es.find((e) => e.image)?.image;
  const season = R.seasonOf(new Date());
  view.innerHTML = `<div class="hero" ${photo ? `style="background-image:url(${photo})"` : ''}>${photo ? '' : '🪴'}</div>
    ${p.species ? `<p class="note">${esc(p.species)}</p>` : ''}
    <div class="card status"><b>💧 Riego: ${R.label(d)}</b><small>Cada ${R.effectiveInterval(p.intervalDays, new Date())} días en ${season} (base ${p.intervalDays}).</small></div>
    <div class="actions"><button class="btn primary" id="water">💧 Regada</button><button class="btn" id="photo">📷 Foto</button><button class="btn" id="ask">❓ Preguntar</button></div>
    <button class="btn wide" id="edit">✏️ Editar planta</button>
    <h2>Historial</h2>${es.map(entryHtml).join('') || '<p class="note">Todavía no hay nada.</p>'}`;
  $('water').onclick = async () => { await S.addEntry({ plantId: id, type: 'care', date: Date.now(), question: null, answer: null, image: null }); toast('Riego apuntado 💧'); plantPage(id); };
  $('photo').onclick = () => consult(p, true);
  $('ask').onclick = () => consult(p, false);
  $('edit').onclick = () => editPlant(p);
  view.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if ((await ask({ title: '¿Borrar esta anotación?', buttons: [{ label: 'No', value: false, cancel: true }, { label: 'Borrar', value: true, cls: 'danger' }] })).value) { await S.deleteEntry(+b.dataset.del); plantPage(id); }
  }));
}
function entryHtml(e) {
  const head = e.type === 'care' ? '💧 Riego' : e.type === 'question' ? '❓ Pregunta' : e.type === 'photo' ? '📷 Foto' : '📝 Nota';
  return `<div class="card entry"><div class="d">${head} · ${fmt(e.date)} <button class="icon" style="width:28px;height:28px;font-size:16px;float:right" data-del="${e.id}" aria-label="Borrar">✕</button></div>
    ${e.question ? `<div class="q">${esc(e.question)}</div>` : ''}${e.answer ? `<div class="a">${esc(e.answer)}</div>` : ''}${e.image ? `<img src="${e.image}" alt="Foto de la planta" loading="lazy">` : ''}</div>`;
}

async function consult(p, withPhoto) {
  const key = needKey(); if (!key) return;
  let photo = null;
  if (withPhoto) { photo = await pickPhoto(); if (!photo) return; }
  const q = await ask({
    title: withPhoto ? 'Foto nueva' : 'Pregunta sobre ' + p.name,
    fields: `<label>${withPhoto ? '¿Quieres preguntar algo? (opcional)' : 'Tu pregunta'}<textarea name="q" ${withPhoto ? '' : 'required'} placeholder="Por ejemplo: ¿por qué tiene las hojas marrones?"></textarea></label>`,
    buttons: [{ label: 'Cancelar', value: false, cancel: true }, { label: 'Enviar', value: true, cls: 'primary' }],
  });
  if (!q.value) return;
  busy(true, 'Claude está pensando…');
  try {
    const cand = { ...p, photo: photo ? null : await lastPhoto(p.id), history: await historyText(p.id) };
    const a = await C.analyze({ key, photo, question: q.form.q, candidates: [cand], identify: false });
    await S.addEntry({ plantId: p.id, type: photo ? 'photo' : 'question', date: Date.now(), image: photo, question: q.form.q?.trim() || null, answer: a.answer });
  } catch (e) { busy(false); return info('No se pudo consultar', e.message); }
  busy(false);
  plantPage(p.id);
}

async function editPlant(p) {
  const q = await ask({
    title: 'Editar planta',
    fields: `<label>Nombre<input type="text" name="name" value="${esc(p.name)}" required></label>
      <label>Especie<input type="text" name="species" value="${esc(p.species)}"></label>
      <label>Regar cada (días, en primavera u otoño)<input type="number" name="days" min="1" max="60" value="${p.intervalDays}"></label>`,
    buttons: [{ label: 'Borrar planta', value: 'del', cls: 'danger' }, { label: 'Cancelar', value: false, cancel: true }, { label: 'Guardar', value: true, cls: 'primary' }],
  });
  if (q.value === 'del') {
    if ((await ask({ title: `¿Borrar «${p.name}» y todo su historial?`, body: '<p>No se puede deshacer.</p>', buttons: [{ label: 'No', value: false, cancel: true }, { label: 'Borrar', value: true, cls: 'danger' }] })).value) { await S.deletePlant(p.id); location.hash = '#/'; }
  } else if (q.value && q.form.name?.trim()) {
    await S.putPlant({ ...p, name: q.form.name.trim(), species: q.form.species.trim(), intervalDays: clampDays(q.form.days) });
    plantPage(p.id);
  }
}

// ---------- Ajustes ----------
async function settings() {
  setBar('Ajustes', true);
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  view.innerHTML = `<h2>Clave de Claude</h2><div class="card entry">
    <p class="note">Se guarda solo en este móvil. Hace falta para que Claude mire las fotos y responda.</p>
    <input type="password" id="key" placeholder="sk-ant-…" value="${esc(S.getKey())}" autocomplete="off">
    <button class="btn primary wide" id="saveKey">Guardar clave</button></div>
    <h2>Aviso de riego</h2><div class="card entry">
    <p class="note">Al abrir la app te avisa de las plantas que toca regar, y el icono muestra cuántas son. Avisos con la app cerrada no son posibles sin un servidor.</p>
    <button class="btn wide" id="notif">${localStorage.getItem('notif') === '1' ? '🔔 Aviso activado (desactivar)' : '🔕 Activar aviso al abrir'}</button></div>
    <h2>Copia de seguridad</h2><div class="card entry">
    <p class="note">Tus plantas y fotos solo están en este móvil. Guarda una copia de vez en cuando (no incluye la clave). Sirve también para pasar datos de la app de Android o iOS.</p>
    <button class="btn wide" id="export">⬇️ Guardar copia</button>
    <button class="btn wide danger" id="import">⬆️ Restaurar copia (reemplaza todo)</button></div>`;
  $('saveKey').onclick = () => { S.setKey($('key').value.trim()); toast('Clave guardada'); };
  $('notif').onclick = async () => {
    if (localStorage.getItem('notif') === '1') localStorage.removeItem('notif');
    else if (perm === 'unsupported') return info('No disponible', 'Este navegador no permite avisos. En iPhone, añade primero la app a la pantalla de inicio.');
    else if ((await Notification.requestPermission()) === 'granted') localStorage.setItem('notif', '1');
    else return info('Sin permiso', 'No diste permiso para los avisos.');
    settings();
  };
  $('export').onclick = async () => {
    const blob = await exportZip();
    const file = new File([blob], `cuidaplantas-${new Date().toISOString().slice(0, 10)}.zip`, { type: 'application/zip' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Copia de Cuida Plantas' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $('import').onclick = () => {
    const f = $('importFile'); f.value = '';
    f.onchange = async () => {
      const file = f.files[0]; if (!file) return;
      const ok = await ask({ title: '¿Reemplazar todos los datos?', body: '<p>Se borrarán las plantas y fotos de este móvil y se pondrán las de la copia.</p>', buttons: [{ label: 'No', value: false, cancel: true }, { label: 'Sí, restaurar', value: true, cls: 'danger' }] });
      if (!ok.value) return;
      busy(true, 'Restaurando…');
      try { const r = await importZip(await file.arrayBuffer()); busy(false); await info('Copia restaurada', `${r.plants} plantas y ${r.entries} anotaciones.`); location.hash = '#/'; }
      catch (e) { busy(false); info('No se pudo restaurar', e.message); }
    };
    f.click();
  };
}

function setBar(title, back) { $('title').textContent = title; $('back').hidden = !back; }
$('back').onclick = () => (history.length > 1 ? history.back() : (location.hash = '#/'));
$('gear').onclick = () => (location.hash = '#/ajustes');

async function route() {
  const h = location.hash;
  window.scrollTo(0, 0);
  if (h.startsWith('#/p/')) return plantPage(+h.slice(4));
  if (h === '#/ajustes') return settings();
  return home();
}
addEventListener('hashchange', route);
route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
