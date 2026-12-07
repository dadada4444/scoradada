// Analyse d'une photo de plateau par l'IA (Google Gemini, clé Google AI Studio), directement depuis le téléphone.
// La clé API est saisie par l'utilisateur et reste UNIQUEMENT sur cet appareil
// (jamais dans le dépôt GitHub, jamais dans l'export des données).
import { esc, showModal } from './ui.js';

const KEY_STORAGE = 'scoradada:gemini-key';
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
/** Modèles essayés dans l'ordre (gratuits dans Google AI Studio) : si l'un n'existe plus, on passe au suivant. */
export const MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.1-flash-lite', 'gemini-flash-latest'];
const MODEL_STORAGE = 'scoradada:gemini-model'; // dernier modèle qui a répondu : essayé en premier la fois suivante

/** Ordre d'essai des modèles : celui qui a marché la dernière fois d'abord */
export function modelOrder(last = readLastModel(), models = MODELS) {
  return models.includes(last) ? [last, ...models.filter((m) => m !== last)] : [...models];
}
function readLastModel() {
  try {
    return localStorage.getItem(MODEL_STORAGE) || '';
  } catch {
    return '';
  }
}
function rememberModel(m) {
  try {
    localStorage.setItem(MODEL_STORAGE, m);
  } catch {
    /* stockage indisponible */
  }
}
const TIMEOUT_MS = 240_000;

// Photo réduite : assez nette pour voir les wagons, assez légère pour l'envoi
const MAX_EDGE = 3072;
const MAX_PIXELS = 6_000_000;

try {
  localStorage.removeItem('scoradada:anthropic-key'); // ancienne version (Claude) : on ne garde pas de clé inutile
} catch {
  /* stockage indisponible */
}

export const getKey = () => {
  try {
    return localStorage.getItem(KEY_STORAGE) || '';
  } catch {
    return '';
  }
};
const setKey = (k) => (k ? localStorage.setItem(KEY_STORAGE, k) : localStorage.removeItem(KEY_STORAGE));

/** Fenêtre de saisie de la clé API. Retourne true si une clé est enregistrée. */
export async function keyDialog() {
  let input;
  const has = Boolean(getKey());
  const choice = await showModal({
    title: '🔑 Clé IA (Google Gemini)',
    body: `<p class="small">Pour compter les points sur une photo, l'appli utilise l'IA Gemini de Google. Il faut une clé API gratuite :</p>
      <ol class="small">
        <li>Va sur <strong>aistudio.google.com</strong> et connecte-toi avec ton compte Google.</li>
        <li>Menu <strong>Get API key</strong> → <strong>Create API key</strong>.</li>
        <li>Copie la clé (elle commence par <code>AIza…</code>) et colle-la ici.</li>
      </ol>
      <p class="small">🔒 La clé reste <strong>uniquement sur ce téléphone</strong> : elle n'est ni dans GitHub, ni dans l'export des données.
      Gratuit dans la limite du quota Google (largement assez pour quelques parties). En version gratuite, Google peut utiliser les photos envoyées pour améliorer ses produits.</p>
      <label class="small" for="ai-key">Clé API</label>
      <input id="ai-key" class="text" type="password" autocomplete="off" spellcheck="false" placeholder="${has ? '•••••••• (déjà enregistrée)' : 'AIza…'}">`,
    buttons: [
      ...(has ? [{ label: 'Oublier la clé', value: 'forget', danger: true }] : []),
      { label: 'Tester la clé', value: 'test' },
      { label: 'Annuler', value: null },
      { label: 'Enregistrer', value: 'save', primary: true },
    ],
    onOpen: (wrap) => {
      input = wrap.querySelector('#ai-key');
      input.focus();
    },
  });
  if (choice === 'forget') setKey('');
  if ((choice === 'save' || choice === 'test') && input.value.trim()) setKey(input.value.trim());
  if (choice === 'test') await showKeyTest();
  return Boolean(getKey());
}

/** Réduit la photo et la renvoie en JPEG base64 */
export async function photoToBase64(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height), Math.sqrt(MAX_PIXELS / (bmp.width * bmp.height)));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  const dataUrl = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
  return { data: String(dataUrl).split(',')[1], width: w, height: h };
}

/** Petite fenêtre « en cours » sans bouton. Retourne une fonction pour la fermer. */
export function busyOverlay(text) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal" role="status" aria-live="polite"><p class="ai-spin" aria-hidden="true">🤖</p><p class="big">${esc(text)}</p><p class="muted small">Cela peut prendre une minute…</p></div>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  close.update = (t) => {
    const el = wrap.querySelector('.big');
    if (el) el.textContent = t;
  };
  return close;
}

/** Découpage d'une photo en zones pour que l'IA « zoome » : nombre de colonnes et de lignes */
export function tileGrid(width, height, photos = 1) {
  const landscape = width >= height;
  if (photos >= 3) return landscape ? [2, 1] : [1, 2];
  if (photos === 2) return [2, 2];
  return landscape ? [3, 2] : [2, 3];
}

/** Rectangles des zones (en pixels), qui se chevauchent un peu pour ne pas couper une route en deux */
export function tileRects(width, height, cols, rows, overlap = 0.2) {
  const tw = width / (cols - (cols - 1) * overlap);
  const th = height / (rows - (rows - 1) * overlap);
  const rects = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = Math.round(c * tw * (1 - overlap));
      const y = Math.round(r * th * (1 - overlap));
      rects.push({ x, y, w: Math.min(Math.round(tw), width - x), h: Math.min(Math.round(th), height - y) });
    }
  }
  return rects;
}

const loadImage = (data) =>
  new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = `data:image/jpeg;base64,${data}`;
  });

async function canvasToBase64(canvas, quality = 0.88) {
  return String(canvas.toDataURL('image/jpeg', quality)).split(',')[1];
}

/** Découpe une photo (base64) en zones ; renvoie aussi une vue d'ensemble réduite */
export async function cutTiles(data, photos = 1, maxEdge = 1600) {
  const img = await loadImage(data);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const [cols, rows] = tileGrid(W, H, photos);
  const tiles = [];
  for (const r of tileRects(W, H, cols, rows)) {
    const k = Math.min(1, maxEdge / Math.max(r.w, r.h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(r.w * k);
    canvas.height = Math.round(r.h * k);
    canvas.getContext('2d').drawImage(img, r.x, r.y, r.w, r.h, 0, 0, canvas.width, canvas.height);
    tiles.push(await canvasToBase64(canvas));
  }
  const k = Math.min(1, 1024 / Math.max(W, H));
  const ov = document.createElement('canvas');
  ov.width = Math.round(W * k);
  ov.height = Math.round(H * k);
  ov.getContext('2d').drawImage(img, 0, 0, ov.width, ov.height);
  return { overview: await canvasToBase64(ov, 0.8), tiles };
}

/** Lance fn sur chaque élément, au plus `limit` à la fois (pour ne pas dépasser le quota par minute) */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const k = next++;
      try {
        out[k] = { ok: true, value: await fn(items[k], k) };
      } catch (error) {
        out[k] = { ok: false, error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * Convertit un schéma JSON standard vers le format « responseSchema » de Gemini
 * (types en majuscules, pas de additionalProperties, ordre des propriétés conservé).
 */
export function toGeminiSchema(s) {
  const out = { type: String(s.type).toUpperCase() };
  if (s.description) out.description = s.description;
  if (s.enum) out.enum = s.enum;
  if (s.items) out.items = toGeminiSchema(s.items);
  if (s.properties) {
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
    out.propertyOrdering = Object.keys(s.properties);
  }
  if (s.required) out.required = s.required;
  return out;
}

/** Message d'erreur lisible pour l'utilisateur, d'après la réponse HTTP de Google */
export function explain(status, body, tried = []) {
  const msg = body?.error?.message || '';
  const detail = tried.length > 1 ? ` [${tried.map((t) => `${t.model} : ${t.status}`).join(' · ')}]` : '';
  if (status >= 500) return `Les serveurs de Google refusent la demande (erreur ${status}${msg ? ` : « ${msg} »` : ''}), même après plusieurs essais et ${tried.length || 1} modèle(s).${detail} Réessaie plus tard, ou touche 🔑 Clé IA → Tester la clé. Tes photos sont gardées.`;
  const reason = JSON.stringify(body?.error?.details || '');
  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(reason + msg)) return 'Clé API refusée : vérifie-la dans 🔑 Clé IA.';
  if (status === 401 || status === 403) return `Cette clé n'a pas accès à Gemini (${msg || status}). Vérifie-la sur aistudio.google.com.`;
  if (status === 429) return 'Quota gratuit Gemini atteint pour le moment : réessaie dans quelques minutes (ou demain si le quota du jour est épuisé).';
  return `Erreur de l'IA (${status}) : ${msg || 'inconnue'}`;
}

async function callModel(model, key, payload) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    const body = await res.json().catch(() => null);
    return { status: res.status, ok: res.ok, body };
  } catch (err) {
    if (err.name === 'AbortError') throw new Error("L'analyse a pris trop de temps. Réessaie avec une photo plus nette.");
    throw new Error('Pas de connexion internet (ou Gemini injoignable).');
  } finally {
    clearTimeout(timer);
  }
}

/** Extrait l'objet JSON de la réponse de generateContent (ou lève une Error en français) */
export function readResponse(body) {
  if (body?.promptFeedback?.blockReason) throw new Error(`Gemini a refusé d'analyser cette image (${body.promptFeedback.blockReason}).`);
  const cand = body?.candidates?.[0];
  if (!cand) throw new Error("Pas de réponse de l'IA. Réessaie.");
  if (cand.finishReason === 'MAX_TOKENS') throw new Error("La réponse de l'IA était trop longue. Réessaie.");
  if (cand.finishReason && !['STOP', 'FINISH_REASON_UNSPECIFIED'].includes(cand.finishReason)) {
    throw new Error(`L'IA s'est arrêtée (${cand.finishReason}). Réessaie avec une autre photo.`);
  }
  const text = (cand.content?.parts || [])
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/g, '');
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Réponse de l'IA illisible. Réessaie.");
  }
}

/**
 * Envoie une ou plusieurs images à Gemini et renvoie l'objet JSON conforme au schéma.
 * Lève une Error avec un message en français en cas de problème.
 */
export async function analyseImage({ image, images = image ? [image] : [], prompt, schema }) {
  const key = getKey();
  if (!key) throw new Error('Aucune clé IA enregistrée.');
  const payload = {
    contents: [
      {
        role: 'user',
        parts: [
          ...images.flatMap((data, k) => [
            ...(images.length > 1 ? [{ text: `Photo ${k + 1} / ${images.length}:` }] : []),
            { inline_data: { mime_type: 'image/jpeg', data } },
          ]),
          { text: prompt },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: toGeminiSchema(schema),
      temperature: 0.2,
    },
  };

  const r = await withFallback((model) => callModel(model, key, payload), modelOrder());
  if (!r.ok) throw new Error(explain(r.status, r.body, r.tried));
  rememberModel(r.tried.at(-1).model);
  return readResponse(r.body);
}

const BUSY = [500, 502, 503, 504]; // serveurs Google surchargés ou en panne passagère
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

/**
 * Essaie les modèles dans l'ordre. Serveur surchargé (503…) : on réessaie le même modèle
 * après une courte pause, puis on passe au suivant. Modèle inconnu (404) ou quota de ce
 * modèle épuisé (429) : on passe directement au suivant.
 */
export async function withFallback(call, models = MODELS, delays = [3000], wait = sleep) {
  let r;
  const tried = [];
  for (const model of models) {
    for (let attempt = 0; ; attempt++) {
      r = await call(model);
      tried.push({ model, status: r.status, msg: r.body?.error?.message || '' });
      r.tried = tried;
      if (r.ok) return r;
      if (BUSY.includes(r.status) && attempt < delays.length) {
        await wait(delays[attempt]);
        continue;
      }
      break;
    }
    if (![404, 429, ...BUSY].includes(r.status)) return r; // erreur définitive (clé refusée…) : inutile d'insister
  }
  return r;
}

/** Petite demande sans photo à chaque modèle, pour savoir si la clé marche et quels modèles répondent */
export async function testKey(key = getKey(), models = MODELS) {
  const payload = { contents: [{ role: 'user', parts: [{ text: 'Réponds seulement : OK' }] }] };
  const out = [];
  for (const model of models) {
    try {
      const r = await callModel(model, key, payload);
      out.push({ model, ok: r.ok, status: r.status, msg: r.body?.error?.message || '' });
    } catch (err) {
      out.push({ model, ok: false, status: 0, msg: err.message });
    }
  }
  return out;
}

async function showKeyTest() {
  if (!getKey()) return;
  const close = busyOverlay('Test de la clé…');
  const res = await testKey();
  close();
  const anyOk = res.some((x) => x.ok);
  await showModal({
    title: anyOk ? '✅ La clé fonctionne' : '❌ Aucun modèle ne répond',
    body: `<ul class="rows small" style="text-align:left">${res
      .map((x) => `<li class="row-item"><span>${x.ok ? '✅' : '❌'} ${esc(x.model)}</span><span class="muted">${x.ok ? 'OK' : esc(`${x.status || ''} ${x.msg}`.trim().slice(0, 140))}</span></li>`)
      .join('')}</ul>
      <p class="muted small">${anyOk ? "Si l'analyse des photos échoue alors que ce test passe, le problème vient des photos (trop lourdes ?) : essaie avec une seule photo." : "Fais une capture d'écran de ce message pour qu'on puisse comprendre le problème."}</p>`,
  });
}
