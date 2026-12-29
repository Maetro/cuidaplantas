// Consulta a la API de Claude directamente desde el navegador, con la clave que pega el usuario.
export const MODEL = 'claude-sonnet-5-6';
export class ClaudeError extends Error {}

const SYSTEM = (identify) => `Eres un jardinero experto y paciente que ayuda a una persona mayor a cuidar las plantas de su casa.
Responde siempre en español, con frases cortas y palabras sencillas, sin tecnicismos ni formato (sin Markdown, sin listas con símbolos).
${identify ? 'Si te muestro plantas registradas, compara la foto nueva con ellas y di cuál es. Si no se parece a ninguna, plant_id debe ser null.' : 'La foto es de la planta registrada que se indica; plant_id es ese id.'}
Si algo es grave (plaga, podredumbre), dilo con claridad pero con calma.
Contesta SOLO con un objeto JSON, sin texto antes ni después, con estos campos:
{"plant_id": número o null, "is_plant": true/false, "species": "nombre común y científico si lo sabes", "suggested_name": "nombre corto y cariñoso, por ejemplo Monstera", "watering_interval_days": número de días entre riegos en primavera u otoño, "answer": "respuesta a la pregunta y estado de la planta, máximo 5 frases"}`;

const text = (t) => ({ type: 'text', text: t });
const image = (url) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: url.split(',')[1] } });

/** candidates: [{id,name,species,photo(dataURL),history}] */
export async function analyze({ key, photo, question, candidates, identify }) {
  const content = [];
  for (const c of candidates) {
    content.push(text(`Planta registrada id=${c.id}, nombre "${c.name}"${c.species ? ', especie ' + c.species : ''}${c.history ? '. Historial reciente:\n' + c.history : ''}${c.photo ? '. Su última foto:' : '. (Sin foto.)'}`));
    if (c.photo) content.push(image(c.photo));
  }
  content.push(text(photo ? 'Foto nueva que acaba de hacer el usuario:' : 'El usuario no ha enviado foto.'));
  if (photo) content.push(image(photo));
  content.push(text('Pregunta del usuario: ' + (question?.trim() || '(ninguna, solo quiere revisar la planta)')));
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: MODEL, max_tokens: 1024, system: SYSTEM(identify), messages: [{ role: 'user', content }] }),
    });
  } catch { throw new ClaudeError('No hay conexión con internet.'); }
  if (!r.ok) throw new ClaudeError(r.status === 401 ? 'La clave de Claude no es correcta. Revísala en Ajustes.' : r.status === 429 ? 'Demasiadas consultas seguidas. Espera un momento.' : `Error de Claude (${r.status}).`);
  const j = await r.json();
  return parse(j.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
}

export function parse(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  const fallback = { plantId: null, isPlant: true, species: '', suggestedName: '', intervalDays: null, answer: t.trim() };
  if (a < 0 || b <= a) return fallback;
  try {
    const o = JSON.parse(t.slice(a, b + 1));
    const iv = Number(o.watering_interval_days);
    return {
      plantId: Number.isInteger(o.plant_id) ? o.plant_id : null,
      isPlant: o.is_plant !== false,
      species: o.species || '', suggestedName: o.suggested_name || '',
      intervalDays: iv >= 1 && iv <= 60 ? Math.round(iv) : null,
      answer: (o.answer || '').trim(),
    };
  } catch { return fallback; }
}

/** Reduce la foto a 1280 px máx. y JPEG para que pese poco. */
export async function shrink(file, max = 1280) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
