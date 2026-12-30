import * as A from './api.js';
import * as R from './riego.js';
import { shrink } from './claude.js';
import { exportZip, importZip } from './backup.js';

const $ = (id) => document.getElementById(id);
const view = $('view'), dlg = $('dlg');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (t) => new Date(t).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const photo = (name) => A.photoUrl(name);

function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500); }
function busy(on, msg) { $('busy').hidden = !on; if (msg) $('busyText').textContent = msg; }

/** Diálogo sencillo: devuelve {value, form} del botón pulsado. */
function ask({ title, body = '', fields = '', buttons, dismissable = true }) {
  return new Promise((res) => {
    dlg.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${body}${fields}<div class="row">${buttons
      .map((b, i) => `<button class="btn ${b.cls || ''}" value="${i}" ${b.cancel ? 'formnovalidate' : ''}>${esc(b.label)}</button>`).join('')}</div></form>`;
    dlg.oncancel = (e) => { if (!dismissable) e.preventDefault(); };
    dlg.onclose = () => {
      const b = buttons[+dlg.returnValue];
      res(b ? { value: b.value, form: Object.fromEntries(new FormData(dlg.querySelector('form'))) } : { value: null, form: {} });
    };
    dlg.returnValue = '';
    dlg.showModal();
  });
}
const info = (title, text) => ask({ title, body: `<p>${esc(text)}</p>`, buttons: [{ label: 'Vale', value: true, cls: 'primary' }] });
const confirmBox = (title, body, label = 'Borrar') => ask({ title, body: body ? `<p>${esc(body)}</p>` : '', buttons: [{ label: 'No', value: false, cancel: true }, { label, value: true, cls: 'danger' }] }).then((r) => r.value);

function pickPhoto() {
  return new Promise((res) => {
    const f = $('file'); f.value = '';
    f.onchange = async () => { const file = f.files[0]; res(file ? await shrink(file) : null); };
    f.oncancel = () => res(null);
    f.click();
  });
}

// ---------- Acceso y casa ----------
let houses = [], house = null;

/** El código de acceso solo se pide si el servidor lo exige (401); si no, se entra directamente. */
async function askCode() {
  const q = await ask({
    title: 'Código de acceso', dismissable: false,
    body: '<p>Esta app pide un código de acceso. Escríbelo una vez en este móvil.</p>',
    fields: '<label>Código<input type="password" name="code" required autocomplete="off"></label>',
    buttons: [{ label: 'Entrar', value: true, cls: 'primary' }],
  });
  A.cfg.code(q.form.code?.trim());
}

async function setup() {
  await loadHouses();
  house = houses.find((h) => h.id === A.cfg.houseId());
  if (!house) { house = await pickHouse(true); }
  A.cfg.houseId(house.id);
  // El nombre se pide una sola vez por móvil (también a quien ya eligió casa antes y no lo puso).
  while (!A.cfg.person()) {
    const q = await ask({
      title: '¿Cómo te llamas?', dismissable: false,
      body: '<p>Así se apunta quién riega cada planta. Lo recordaré en este móvil y lo puedes cambiar en Ajustes.</p>',
      fields: '<label>Tu nombre<input type="text" name="person" required autocomplete="given-name"></label>',
      buttons: [{ label: 'Seguir', value: true, cls: 'primary' }],
    });
    A.cfg.person(q.form.person?.trim());
  }
}

async function loadHouses() {
  for (;;) {
    try { houses = await A.houses(); break; }
    catch (e) {
      if (e.status === 401) { if (A.cfg.code()) await info('Código incorrecto', 'Revisa el código de acceso y vuelve a probar.'); A.cfg.code(''); await askCode(); continue; }
      await info('Sin conexión', e.message + ' Se volverá a intentar.');
    }
  }
  if (!houses.length) { await info('Servidor sin casas', 'El servidor no tiene casas creadas. Avisa a quien lo administra.'); return loadHouses(); }
}

/** Elegir casa. En el primer uso (forced) no se puede cerrar sin elegir. Se recuerda la elección. */
function pickHouse(forced = false) {
  return new Promise((res) => {
    dlg.innerHTML = `<form method="dialog"><h3>${forced ? '¿Qué casa quieres cuidar?' : 'Cambiar de casa'}</h3>
      ${houses.map((h) => `<button class="btn wide ${house && h.id === house.id ? 'primary' : ''}" value="${h.id}" style="font-size:22px;padding:18px">🏠 ${esc(h.name)}</button>`).join('')}
      ${forced ? '' : '<div class="row"><button class="btn" value="x" formnovalidate>Cerrar</button></div>'}</form>`;
    dlg.oncancel = (e) => { if (forced) e.preventDefault(); };
    dlg.onclose = () => {
      const h = houses.find((x) => x.id === +dlg.returnValue);
      if (!h) return res(house);
      const changed = !house || h.id !== house.id;
      house = h; A.cfg.houseId(h.id);
      res(h);
      if (changed && !forced) { if (location.hash && location.hash !== '#/') location.hash = '#/'; else route(); }
    };
    dlg.returnValue = '';
    dlg.showModal();
  });
}

// ---------- Utilidades ----------
const lastWatered = (p) => p.lastWatered?.date ?? p.createdAt;
const clampDays = (v) => Math.min(60, Math.max(1, parseInt(v, 10) || 7));
const when = (t) => { const d = Math.round((Date.now() - t) / 86400000); return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`; };
const fail = (e) => (e.status === 401 ? (A.cfg.code(''), setup().then(route)) : info('Algo ha fallado', e.message));
const who = (w) => (w?.person ? `Regó ${esc(w.person)}` : 'Regada');

// ---------- Pantalla principal ----------
async function home() {
  setBar('Mis plantas', false);
  let plants;
  try { plants = await A.plants(house.id); } catch (e) { return fail(e); }
  const cards = plants.map((p) => ({ p, d: R.daysUntilWatering(lastWatered(p), p.intervalDays) })).sort((a, b) => a.d - b.d);
  const due = cards.filter((c) => c.d <= 0).length;
  navigator.setAppBadge?.(due || 0).catch?.(() => {});
  const season = R.seasonOf(new Date());
  view.innerHTML = `<button class="btn wide" id="house">🏠 ${esc(house.name)} ▾</button>` + (cards.length
    ? `<p class="note">Ahora es ${season}. ${R.SEASONS[season].hint}</p>${due ? `<p><b>💧 ${due === 1 ? 'Hay 1 planta' : `Hay ${due} plantas`} para regar.</b></p>` : ''}
       <div class="grid">${cards.map(({ p, d }) => `<button class="card plant" data-id="${p.id}">
         <div class="ph" ${p.lastPhoto ? `style="background-image:url(${photo(p.lastPhoto)})"` : ''}>${p.lastPhoto ? '' : '🪴'}</div>
         <div class="info"><b>${esc(p.name)}</b><span class="badge ${d <= 0 ? 'due' : d <= 1 ? 'soon' : ''}">💧 ${R.label(d)}</span>
         ${p.lastWatered ? `<small class="note">${who(p.lastWatered)} ${when(p.lastWatered.date)}</small>` : ''}</div></button>`).join('')}</div>`
    : `<div class="empty"><div class="big">🪴</div><p>Aún no hay plantas en esta casa.<br>Hazle una foto a la primera con el botón verde.</p></div>`)
    + `<button class="fab" id="add">📷 Foto de planta</button>`;
  view.querySelectorAll('.plant').forEach((b) => (b.onclick = () => (location.hash = `#/p/${b.dataset.id}`)));
  $('add').onclick = () => addFromPhoto(plants);
  $('house').onclick = () => pickHouse(false);
  maybeNotify(due);
}

async function maybeNotify(due) {
  if (!due || localStorage.getItem('notif') !== '1' || !('Notification' in window) || Notification.permission !== 'granted') return;
  if (localStorage.getItem('notifDay') === new Date().toDateString()) return;
  localStorage.setItem('notifDay', new Date().toDateString());
  const reg = await navigator.serviceWorker?.ready;
  reg?.showNotification('Cuida Plantas', { body: due === 1 ? 'Hay 1 planta para regar hoy.' : `Hay ${due} plantas para regar hoy.`, icon: 'icons/icon-192.png' });
}

async function addFromPhoto(plants) {
  const img = await pickPhoto();
  if (!img) return;
  busy(true, 'Claude está mirando la foto…');
  let a = null;
  try { a = await A.analyze({ houseId: house.id, image: img, question: '' }); }
  catch (e) { busy(false); if (e.status === 401) return fail(e); await info('Claude no ha podido mirar la foto', e.message + ' Puedes rellenar la ficha a mano.'); busy(true); }
  busy(false);
  if (a && !a.isPlant) return info('No veo ninguna planta', a.answer || 'Prueba con otra foto más cerca de la planta.');
  try {
    const match = a?.plantId != null && plants.find((p) => p.id === a.plantId);
    if (match) {
      await A.addEntry(match.id, { type: 'photo', image: img, answer: a.answer || null });
      toast(`Es «${match.name}».`);
      location.hash = `#/p/${match.id}`;
      return;
    }
    const q = await ask({
      title: plants.length && a ? 'No parece ninguna de tus plantas' : 'Planta nueva',
      body: `<p>${a ? esc(a.answer) : ''}</p><p><b>¿Es una planta nueva?</b> Claude ha rellenado la ficha; corrígela si hace falta.</p>`,
      fields: `<label>Nombre<input type="text" name="name" value="${esc(a?.suggestedName || '')}" required></label>
               <label>Especie (opcional)<input type="text" name="species" value="${esc(a?.species || '')}"></label>
               <label>Regar cada (días, en primavera u otoño)<input type="number" name="days" min="1" max="60" value="${a?.intervalDays || 7}"></label>
               <label>Agua por riego (ml; un vaso son unos 200)<input type="number" name="water" min="10" max="5000" step="10" value="${a?.waterMl || ''}" placeholder="Claude lo calculará"></label>`,
      buttons: [{ label: 'No', value: false, cancel: true }, { label: 'Sí, añadir', value: true, cls: 'primary' }],
    });
    if (!q.value || !q.form.name?.trim()) return;
    const p = await A.addPlant({ houseId: house.id, name: q.form.name.trim(), species: q.form.species.trim(), intervalDays: clampDays(q.form.days), waterMl: parseInt(q.form.water, 10) || null });
    await A.addEntry(p.id, { type: 'photo', image: img, answer: a?.answer || null });
    location.hash = `#/p/${p.id}`;
  } catch (e) { fail(e); }
}

// ---------- Ficha de planta ----------
async function plantPage(id) {
  let p, es;
  try {
    const list = await A.plants(house.id);
    p = list.find((x) => x.id === id);
    if (!p) return (location.hash = '#/');
    es = await A.entries(id);
  } catch (e) { return fail(e); }
  setBar(p.name, true);
  const d = R.daysUntilWatering(lastWatered(p), p.intervalDays);
  const season = R.seasonOf(new Date());
  view.innerHTML = `<div class="hero" ${p.lastPhoto ? `style="background-image:url(${photo(p.lastPhoto)})"` : ''}>${p.lastPhoto ? '' : '🪴'}</div>
    ${p.species ? `<p class="note">${esc(p.species)}</p>` : ''}
    <div class="card status"><b>💧 Riego: ${R.label(d)}</b>
      <small>${p.lastWatered ? `Última vez: ${when(p.lastWatered.date)}${p.lastWatered.person ? ', ' + esc(p.lastWatered.person) : ''}.` : 'Aún sin regar desde que se añadió.'}</small>
      <small>Cada ${R.effectiveInterval(p.intervalDays, new Date())} días en ${season} (base ${p.intervalDays}).</small>
      ${p.waterMl ? `<small>💦 Echa unos ${R.waterText(p.waterMl)} cada vez.</small>` : '<small>💦 <button class="btn" id="calcWater" style="padding:6px 12px;font-size:15px">Calcular cuánta agua con Claude</button></small>'}</div>
    <div class="actions"><button class="btn primary" id="water">💧 Regada</button><button class="btn" id="photo">📷 Foto</button><button class="btn" id="ask">❓ Preguntar</button></div>
    <button class="btn wide" id="edit">✏️ Editar planta</button>
    <h2>Historial</h2>${es.map(entryHtml).join('') || '<p class="note">Todavía no hay nada.</p>'}`;
  $('water').onclick = async () => {
    if (p.lastWatered && Date.now() - p.lastWatered.date < 3600000 &&
      !(await confirmBox('Ya la regaron hace poco', `${p.lastWatered.person || 'Alguien'} la regó hace menos de una hora. ¿Apuntar otro riego?`, 'Sí, apuntar'))) return;
    try { await A.addEntry(id, { type: 'care' }); toast('Riego apuntado 💧'); plantPage(id); } catch (e) { fail(e); }
  };
  if ($('calcWater')) $('calcWater').onclick = () => estimateWater(p, true);
  if (!p.waterMl) estimateWater(p, false);
  $('photo').onclick = () => consult(p, true);
  $('ask').onclick = () => consult(p, false);
  $('edit').onclick = () => editPlant(p);
  view.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if (await confirmBox('¿Borrar esta anotación?')) { try { await A.deleteEntry(+b.dataset.del); plantPage(id); } catch (e) { fail(e); } }
  }));
}
function entryHtml(e) {
  const head = e.type === 'care' ? '💧 Riego' : e.type === 'question' ? '❓ Pregunta' : e.type === 'photo' ? '📷 Foto' : '📝 Nota';
  return `<div class="card entry"><div class="d">${head} · ${fmt(e.date)}${e.person ? ' · ' + esc(e.person) : ''} <button class="icon" style="width:28px;height:28px;font-size:16px;float:right" data-del="${e.id}" aria-label="Borrar">✕</button></div>
    ${e.question ? `<div class="q">${esc(e.question)}</div>` : ''}${e.answer ? `<div class="a">${esc(e.answer)}</div>` : ''}${e.photo ? `<img src="${photo(e.photo)}" alt="Foto de la planta" loading="lazy">` : ''}</div>`;
}

/** Pide a Claude la cantidad de agua por riego y la guarda en la planta. En automático se intenta una vez por sesión. */
async function estimateWater(p, manual) {
  const k = 'water' + p.id;
  if (!manual && (!p.lastPhoto || sessionStorage.getItem(k))) return;
  sessionStorage.setItem(k, '1');
  if (manual) busy(true, 'Claude está calculando…');
  try {
    const a = await A.analyze({ plantId: p.id, question: 'Dime cuánta agua necesita esta planta en cada riego, según su especie y el tamaño de la planta y la maceta.' });
    if (!a.waterMl) throw new Error('Claude no ha podido calcularlo con esta foto.');
    await A.updatePlant(p.id, { name: p.name, species: p.species || a.species || '', intervalDays: p.intervalDays, waterMl: a.waterMl });
    if (manual) busy(false);
    if (location.hash === `#/p/${p.id}`) plantPage(p.id);
  } catch (e) { if (manual) { busy(false); info('No se pudo calcular', e.message); } }
}

async function consult(p, withPhoto) {
  let img = null;
  if (withPhoto) { img = await pickPhoto(); if (!img) return; }
  const q = await ask({
    title: withPhoto ? 'Foto nueva' : 'Pregunta sobre ' + p.name,
    fields: `<label>${withPhoto ? '¿Quieres preguntar algo? (opcional)' : 'Tu pregunta'}<textarea name="q" ${withPhoto ? '' : 'required'} placeholder="Por ejemplo: ¿por qué tiene las hojas marrones?"></textarea></label>`,
    buttons: [{ label: 'Cancelar', value: false, cancel: true }, { label: 'Enviar', value: true, cls: 'primary' }],
  });
  if (!q.value) return;
  busy(true, 'Claude está pensando…');
  try {
    const a = await A.analyze({ plantId: p.id, image: img, question: q.form.q || '' });
    await A.addEntry(p.id, { type: img ? 'photo' : 'question', image: img, question: q.form.q?.trim() || null, answer: a.answer });
    if (!p.waterMl && a.waterMl) await A.updatePlant(p.id, { name: p.name, species: p.species, intervalDays: p.intervalDays, waterMl: a.waterMl });
  } catch (e) { busy(false); return fail(e); }
  busy(false);
  plantPage(p.id);
}

async function editPlant(p) {
  const q = await ask({
    title: 'Editar planta',
    fields: `<label>Nombre<input type="text" name="name" value="${esc(p.name)}" required></label>
      <label>Especie<input type="text" name="species" value="${esc(p.species)}"></label>
      <label>Regar cada (días, en primavera u otoño)<input type="number" name="days" min="1" max="60" value="${p.intervalDays}"></label>
      <label>Agua por riego (ml; un vaso son unos 200)<input type="number" name="water" min="10" max="5000" step="10" value="${p.waterMl || ''}"></label>`,
    buttons: [{ label: 'Borrar planta', value: 'del', cls: 'danger', cancel: true }, { label: 'Cancelar', value: false, cancel: true }, { label: 'Guardar', value: true, cls: 'primary' }],
  });
  try {
    if (q.value === 'del') {
      if (await confirmBox(`¿Borrar «${p.name}» y todo su historial?`, 'No se puede deshacer y desaparece para todos los de la casa.')) { await A.deletePlant(p.id); location.hash = '#/'; }
    } else if (q.value && q.form.name?.trim()) {
      await A.updatePlant(p.id, { name: q.form.name.trim(), species: q.form.species.trim(), intervalDays: clampDays(q.form.days), waterMl: parseInt(q.form.water, 10) || null });
      plantPage(p.id);
    }
  } catch (e) { fail(e); }
}

// ---------- Ajustes ----------
async function settings() {
  setBar('Ajustes', true);
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  view.innerHTML = `<h2>Casa</h2><div class="card entry">
    <p><b>🏠 ${esc(house.name)}</b></p>
    <button class="btn wide" id="switch">🔁 Cambiar de casa</button></div>
    <h2>Tú</h2><div class="card entry">
    <p class="note">Tu nombre sale en los riegos y anotaciones que haces, para que los demás sepan quién fue.</p>
    <input type="text" id="person" value="${esc(A.cfg.person())}" placeholder="Tu nombre">
    <button class="btn primary wide" id="savePerson">Guardar nombre</button></div>
    <h2>Aviso de riego</h2><div class="card entry">
    <p class="note">Al abrir la app te avisa de las plantas que toca regar, y el icono muestra cuántas son. Avisos con la app cerrada no son posibles sin notificaciones push.</p>
    <button class="btn wide" id="notif">${localStorage.getItem('notif') === '1' ? '🔔 Aviso activado (desactivar)' : '🔕 Activar aviso al abrir'}</button></div>
    <h2>Copia de seguridad</h2><div class="card entry">
    <p class="note">Los datos están en el servidor y los ve todo el que use esta casa. Aun así, puedes guardar una copia de esta casa. Restaurar añade las plantas de la copia a esta casa y no borra nada. Sirve también para pasar datos de las apps de Android o iOS.</p>
    <button class="btn wide" id="export">⬇️ Guardar copia de esta casa</button>
    <button class="btn wide" id="import">⬆️ Añadir plantas desde una copia</button></div>
    <h2>Avanzado</h2><div class="card entry">
    <label>Dirección del servidor<input type="text" id="apiUrl" value="${esc(A.base())}"></label>
    <button class="btn wide" id="saveUrl">Guardar dirección</button>
    ${A.cfg.code() ? '<button class="btn wide danger" id="logout">Borrar el código de acceso de este móvil</button>' : ''}</div>`;
  $('switch').onclick = () => pickHouse(false);
  $('savePerson').onclick = () => { if (!$('person').value.trim()) return toast('Escribe tu nombre'); A.cfg.person($('person').value.trim()); toast('Nombre guardado'); };
  $('notif').onclick = async () => {
    if (localStorage.getItem('notif') === '1') localStorage.removeItem('notif');
    else if (perm === 'unsupported') return info('No disponible', 'Este navegador no permite avisos. En iPhone, añade primero la app a la pantalla de inicio.');
    else if ((await Notification.requestPermission()) === 'granted') localStorage.setItem('notif', '1');
    else return info('Sin permiso', 'No diste permiso para los avisos.');
    settings();
  };
  $('export').onclick = async () => {
    busy(true, 'Preparando la copia…');
    let blob;
    try { blob = await exportZip(house.id); } catch (e) { busy(false); return fail(e); }
    busy(false);
    const file = new File([blob], `cuidaplantas-${new Date().toISOString().slice(0, 10)}.zip`, { type: 'application/zip' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Copia de Cuida Plantas' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $('import').onclick = () => {
    const f = $('importFile'); f.value = '';
    f.onchange = async () => {
      const file = f.files[0]; if (!file) return;
      if (!(await confirmBox('Añadir plantas de la copia', `Se añadirán a la casa «${house.name}». No se borra nada.`, 'Añadir'))) return;
      busy(true, 'Restaurando…');
      try {
        const r = await importZip(await file.arrayBuffer(), house.id);
        busy(false); await info('Copia añadida', `${r.plants} plantas en la casa «${house.name}».`); location.hash = '#/';
      } catch (e) { busy(false); info('No se pudo restaurar', e.message); }
    };
    f.click();
  };
  $('saveUrl').onclick = () => { A.cfg.apiUrl($('apiUrl').value.trim()); toast('Dirección guardada'); };
  if ($('logout')) $('logout').onclick = async () => { if (await confirmBox('¿Borrar el código?', 'Tendrás que escribirlo otra vez si el servidor lo pide.', 'Borrar')) { A.cfg.code(''); location.reload(); } };
}

function setBar(title, back) { $('title').textContent = title; $('back').hidden = !back; }
$('back').onclick = () => (window.history.length > 1 ? window.history.back() : (location.hash = '#/'));
$('gear').onclick = () => (location.hash = '#/ajustes');

async function route() {
  const h = location.hash;
  window.scrollTo(0, 0);
  if (h.startsWith('#/p/')) return plantPage(+h.slice(4));
  if (h === '#/ajustes') return settings();
  return home();
}
addEventListener('hashchange', route);
// Al volver a la app se recarga lo que han hecho los demás.
document.addEventListener('visibilitychange', () => { if (!document.hidden && !dlg.open && $('busy').hidden && location.hash !== '#/ajustes') route(); });
setInterval(() => { if (!document.hidden && !dlg.open && $('busy').hidden && location.hash !== '#/ajustes') { const y = scrollY; route().then(() => scrollTo(0, y)); } }, 60000);

await setup();
route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
