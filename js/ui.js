// Petits composants d'interface réutilisables.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

/** Nouvelle valeur d'un compteur après un clic sur + ou − */
export const bump = (el, current, min, max) => clamp((Number(current) || 0) + Number(el.dataset.delta), min, max);

export function hue(str) {
  let h = 0;
  for (const ch of String(str)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

export function avatar(name) {
  const letter = [...String(name).trim()][0]?.toUpperCase() || '?';
  return `<span class="avatar" style="--hue:${hue(name)}" aria-hidden="true">${esc(letter)}</span>`;
}

/** Compteur avec boutons − / + (gros boutons faciles à toucher) */
export function stepper({ act, value, min = 0, max = 99, label, attrs = '', cls = '' }) {
  return `<div class="stepper ${cls}" role="group" aria-label="${esc(label)}">
    <button type="button" class="step" data-act="${act}" data-delta="-1" ${attrs} ${value <= min ? 'disabled' : ''} aria-label="Moins : ${esc(label)}">−</button>
    <output class="step-val" aria-live="polite">${value}</output>
    <button type="button" class="step" data-act="${act}" data-delta="1" ${attrs} ${value >= max ? 'disabled' : ''} aria-label="Plus : ${esc(label)}">+</button>
  </div>`;
}

/**
 * Fenêtre popup. Retourne une promesse résolue avec la valeur du bouton choisi.
 * buttons: [{ label, value, primary, danger }]
 */
export function showModal({ title, body = '', buttons = [{ label: 'OK', value: true, primary: true }], dismissValue = null, onOpen = null }) {
  return new Promise((resolve) => {
    const previous = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h2 id="modal-title">${title}</h2>
        <div class="modal-body">${body}</div>
        <div class="modal-actions">${buttons
          .map((b, i) => `<button type="button" class="btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}" data-i="${i}">${b.label}</button>`)
          .join('')}</div>
      </div>`;

    const close = (value) => {
      wrap.remove();
      document.removeEventListener('keydown', onKey);
      previous?.focus?.({ preventScroll: true });
      resolve(value);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') close(dismissValue);
    };
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]');
      if (b) close(buttons[Number(b.dataset.i)].value);
      else if (e.target === wrap) close(dismissValue);
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    (wrap.querySelector('.btn.primary') || wrap.querySelector('button'))?.focus();
    onOpen?.(wrap);
  });
}

export const confirmBox = (message, { ok = 'Confirmer', danger = false, title = 'Confirmation' } = {}) =>
  showModal({
    title,
    body: `<p>${message}</p>`,
    buttons: [
      { label: 'Annuler', value: false },
      { label: ok, value: true, primary: true, danger },
    ],
    dismissValue: false,
  });

export const alertBox = (message, title = 'Attention') => showModal({ title, body: `<p>${message}</p>` });
