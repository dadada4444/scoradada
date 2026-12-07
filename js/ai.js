// Analyse d'une photo de plateau par l'IA (Claude), directement depuis le téléphone.
// La clé API est saisie par l'utilisateur et reste UNIQUEMENT sur cet appareil
// (jamais dans le dépôt GitHub, jamais dans l'export des données).
import { esc, showModal } from './ui.js';

const KEY_STORAGE = 'scoradada:anthropic-key';
const SDK_URL = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.12.0/+esm';
export const MODEL = 'claude-opus-5-5';

// Limites de vision du modèle : 2576 px sur le grand côté et ~4784 jetons visuels (≈ 3,5 mégapixels)
const MAX_EDGE = 2576;
const MAX_PIXELS = 3_500_000;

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
    title: '🔑 Clé IA (Anthropic)',
    body: `<p class="small">Pour compter les points sur une photo, l'appli utilise l'IA Claude. Il faut une clé API Anthropic :</p>
      <ol class="small">
        <li>Crée un compte sur <strong>console.anthropic.com</strong> et ajoute un peu de crédit.</li>
        <li>Fixe une <strong>limite de dépense</strong> (Settings → Limits) pour être tranquille.</li>
        <li>Crée une clé (API Keys) et colle-la ici.</li>
      </ol>
      <p class="small">🔒 La clé reste <strong>uniquement sur ce téléphone</strong> : elle n'est ni dans GitHub, ni dans l'export des données. Chaque photo coûte environ 0,10 à 0,30 €.</p>
      <label class="small" for="ai-key">Clé API</label>
      <input id="ai-key" class="text" type="password" autocomplete="off" spellcheck="false" placeholder="${has ? '•••••••• (déjà enregistrée)' : 'sk-ant-…'}">`,
    buttons: [
      ...(has ? [{ label: 'Oublier la clé', value: 'forget', danger: true }] : []),
      { label: 'Annuler', value: null },
      { label: 'Enregistrer', value: 'save', primary: true },
    ],
    onOpen: (wrap) => {
      input = wrap.querySelector('#ai-key');
      input.focus();
    },
  });
  if (choice === 'forget') setKey('');
  if (choice === 'save' && input.value.trim()) setKey(input.value.trim());
  return Boolean(getKey());
}

/** Réduit la photo aux limites du modèle et la renvoie en JPEG base64 */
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
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.88));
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
  return () => wrap.remove();
}

/** Message d'erreur lisible pour l'utilisateur */
function explain(Anthropic, err) {
  if (err instanceof Anthropic.AuthenticationError) return 'Clé API refusée : vérifie-la dans 🔑 Clé IA.';
  if (err instanceof Anthropic.PermissionDeniedError) return "Cette clé n'a pas accès au modèle. Vérifie ton compte Anthropic.";
  if (Anthropic.PaymentRequiredError && err instanceof Anthropic.PaymentRequiredError) return 'Crédit Anthropic insuffisant : ajoute du crédit sur console.anthropic.com.';
  if (err instanceof Anthropic.RateLimitError) return 'Trop de demandes ou crédit épuisé : réessaie dans un moment ou vérifie ton crédit.';
  if (err instanceof Anthropic.BadRequestError) return `Demande refusée par l'API : ${err.message}`;
  if (err instanceof Anthropic.APIConnectionTimeoutError) return "L'analyse a pris trop de temps. Réessaie avec une photo plus nette.";
  if (err instanceof Anthropic.APIConnectionError) return 'Pas de connexion internet.';
  if (err instanceof Anthropic.APIError) return `Erreur de l'IA (${err.status ?? '?'}) : ${err.message}`;
  return err.message || String(err);
}

/**
 * Envoie l'image à Claude et renvoie l'objet JSON conforme au schéma.
 * Lève une Error avec un message en français en cas de problème.
 */
export async function analyseImage({ image, prompt, schema }) {
  const key = getKey();
  if (!key) throw new Error('Aucune clé IA enregistrée.');
  let Anthropic;
  try {
    ({ default: Anthropic } = await import(SDK_URL));
  } catch {
    throw new Error("Impossible de charger le module d'IA (pas de connexion internet ?).");
  }
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, timeout: 240_000, maxRetries: 1 });
  let msg;
  try {
    msg = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'high', format: { type: 'json_schema', schema } },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
            { type: 'text', text: prompt },
          ],
        },
      ],
    });
  } catch (err) {
    throw new Error(explain(Anthropic, err));
  }
  if (msg.stop_reason === 'refusal') throw new Error("L'IA a refusé d'analyser cette image.");
  if (msg.stop_reason === 'max_tokens') throw new Error("La réponse de l'IA était trop longue. Réessaie.");
  const text = msg.content.find((b) => b.type === 'text')?.text;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Réponse de l'IA illisible. Réessaie.");
  }
}
