// Consulta a Claude desde el servidor: la clave nunca sale de aquí.
export const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-6';
export class ClaudeError extends Error {}

export const SYSTEM = (identify) => `Eres un jardinero experto y paciente que ayuda a una persona mayor a cuidar las plantas de su casa.
Responde siempre en español, con frases cortas y palabras sencillas, sin tecnicismos ni formato (sin Markdown, sin listas con símbolos).
${identify ? 'Si te muestro plantas registradas, compara la foto nueva con ellas y di cuál es. Si no se parece a ninguna, plant_id debe ser null.' : 'La foto es de la planta registrada que se indica; plant_id es ese id.'}
Si algo es grave (plaga, podredumbre), dilo con claridad pero con calma.
Contesta SOLO con un objeto JSON, sin texto antes ni después, con estos campos:
{"plant_id": número o null, "is_plant": true/false, "species": "nombre común y científico si lo sabes", "suggested_name": "nombre corto y cariñoso, por ejemplo Monstera", "watering_interval_days": número de días entre riegos en primavera u otoño, "water_ml": mililitros de agua por riego según la especie y el tamaño de la planta y de la maceta (número entero, por ejemplo 250), "answer": "respuesta a la pregunta y estado de la planta, máximo 5 frases"}`;

const text = (t) => ({ type: 'text', text: t });
const image = (b64) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } });

/** candidates: [{id,name,species,photoB64,history}]; photoB64: foto nueva (base64 JPEG) o null. */
export async function analyze({ key, photoB64, question, candidates, identify, fetchImpl = fetch }) {
  const content = [];
  for (const c of candidates) {
    content.push(text(`Planta registrada id=${c.id}, nombre "${c.name}"${c.species ? ', especie ' + c.species : ''}${c.history ? '. Historial reciente:\n' + c.history : ''}${c.photoB64 ? '. Su última foto:' : '. (Sin foto.)'}`));
    if (c.photoB64) content.push(image(c.photoB64));
  }
  content.push(text(photoB64 ? 'Foto nueva que acaba de hacer el usuario:' : 'El usuario no ha enviado foto.'));
  if (photoB64) content.push(image(photoB64));
  content.push(text('Pregunta del usuario: ' + (question?.trim() || '(ninguna, solo quiere revisar la planta)')));
  let r;
  try {
    r = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 1024, system: SYSTEM(identify), messages: [{ role: 'user', content }] }),
      signal: AbortSignal.timeout(90000),
    });
  } catch { throw new ClaudeError('No se pudo contactar con Claude.'); }
  if (!r.ok) {
    console.error('Claude API', r.status);
    throw new ClaudeError(r.status === 429 ? 'Demasiadas consultas seguidas. Espera un momento.' : `Error de Claude (${r.status}).`);
  }
  const j = await r.json();
  return parse(j.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
}

export function parse(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  const fallback = { plantId: null, isPlant: true, species: '', suggestedName: '', intervalDays: null, waterMl: null, answer: t.trim() };
  if (a < 0 || b <= a) return fallback;
  try {
    const o = JSON.parse(t.slice(a, b + 1));
    const iv = Number(o.watering_interval_days), ml = Number(o.water_ml);
    return {
      plantId: Number.isInteger(o.plant_id) ? o.plant_id : null,
      isPlant: o.is_plant !== false,
      species: o.species || '', suggestedName: o.suggested_name || '',
      intervalDays: iv >= 1 && iv <= 60 ? Math.round(iv) : null,
      waterMl: ml >= 20 && ml <= 3000 ? Math.round(ml / 10) * 10 : null,
      answer: (o.answer || '').trim(),
    };
  } catch { return fallback; }
}
