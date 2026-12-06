// Page « Partie » : choix du jeu et des joueurs, puis partie en cours.
import { data, save, uid, addPlayer } from '../store.js';
import { GAMES } from '../games/index.js';
import { esc, avatar, alertBox, confirmBox } from '../ui.js';

let wiz = { type: null, sel: [] };

const nameOf = (id) => data.players.find((p) => p.id === id)?.name ?? '?';

export function theme() {
  const t = data.current?.type || wiz.type;
  return t && GAMES[t] ? GAMES[t].theme : 'default';
}

export function render() {
  if (data.current) {
    const g = GAMES[data.current.type];
    return `${g.render(data.current)}
      <button type="button" class="btn ghost danger block on-bg" data-act="game-abandon">Abandonner la partie</button>`;
  }
  wiz.sel = wiz.sel.filter((id) => data.players.some((p) => p.id === id));
  return wiz.type ? renderPlayers() : renderChoice();
}

function renderChoice() {
  const last = data.games[0];
  return `<section class="panel intro">
      <h2>Nouvelle partie</h2>
      <p class="muted">À quoi joue-t-on ce soir ?</p>
    </section>
    <div class="game-grid">${Object.values(GAMES)
      .map(
        (g) => `<button type="button" class="game-card theme-${g.theme}" data-act="ng-type" data-type="${g.id}">
          <span class="emoji" aria-hidden="true">${g.emoji}</span>
          <span class="gname">${esc(g.name)}</span>
          <span class="gmeta">${esc(g.blurb)} · ${g.min} à ${g.max} joueurs</span>
        </button>`,
      )
      .join('')}</div>
    ${last ? `<p class="on-bg small center">Dernière partie : ${esc(GAMES[last.type]?.name ?? last.type)}, le ${new Date(last.date).toLocaleDateString('fr-FR')}</p>` : ''}`;
}

function renderPlayers() {
  const g = GAMES[wiz.type];
  const n = wiz.sel.length;
  const ok = n >= g.min && n <= g.max;
  const all = [...data.players].sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  return `<section class="panel">
      <button type="button" class="link" data-act="ng-back">← Changer de jeu</button>
      <h2>${g.emoji} ${esc(g.name)}</h2>
      <h3>Qui joue ?</h3>
      ${
        all.length
          ? `<div class="chips">${all
              .map((p) => `<button type="button" class="chip-toggle" aria-pressed="${wiz.sel.includes(p.id)}" data-act="ng-toggle" data-id="${p.id}">${esc(p.name)}</button>`)
              .join('')}</div>`
          : '<p class="muted">Aucun joueur enregistré : ajoute-les ci-dessous.</p>'
      }
      <form class="add-row" data-form="ng-quickadd" autocomplete="off">
        <label class="sr-only" for="ng-new">Nouveau joueur</label>
        <input id="ng-new" name="name" maxlength="24" placeholder="Ajouter un joueur…">
        <button class="btn" type="submit" aria-label="Ajouter le joueur">＋</button>
      </form>
    </section>

    <section class="panel">
      <h3>Ordre autour de la table</h3>
      ${
        n
          ? `<p class="muted small">Dans le sens de la distribution. Le premier donneur sera tiré au sort.</p>
            <ol class="order">${wiz.sel
              .map(
                (id, k) => `<li>
                  <span class="num">${k + 1}</span>${avatar(nameOf(id))}
                  <span class="grow">${esc(nameOf(id))}</span>
                  <button type="button" class="icon-btn" data-act="ng-move" data-k="${k}" data-d="-1" ${k === 0 ? 'disabled' : ''} aria-label="Monter ${esc(nameOf(id))}">↑</button>
                  <button type="button" class="icon-btn" data-act="ng-move" data-k="${k}" data-d="1" ${k === n - 1 ? 'disabled' : ''} aria-label="Descendre ${esc(nameOf(id))}">↓</button>
                </li>`,
              )
              .join('')}</ol>`
          : '<p class="muted small">Touche les joueurs ci-dessus pour les ajouter à la partie.</p>'
      }
      <button type="button" class="btn primary block" data-act="ng-start" ${ok ? '' : 'disabled'}>🎲 Lancer la partie (${n} joueur${n > 1 ? 's' : ''})</button>
      ${ok ? '' : `<p class="muted small center">Il faut entre ${g.min} et ${g.max} joueurs.</p>`}
    </section>`;
}

export const actions = {
  'ng-type'(el) {
    wiz.type = el.dataset.type;
    window.scrollTo(0, 0);
  },
  'ng-back'() {
    wiz.type = null;
  },
  'ng-toggle'(el) {
    const id = el.dataset.id;
    wiz.sel = wiz.sel.includes(id) ? wiz.sel.filter((x) => x !== id) : [...wiz.sel, id];
  },
  'ng-move'(el) {
    const k = Number(el.dataset.k);
    const j = k + Number(el.dataset.d);
    if (j < 0 || j >= wiz.sel.length) return;
    [wiz.sel[k], wiz.sel[j]] = [wiz.sel[j], wiz.sel[k]];
  },
  async 'ng-quickadd'(form) {
    const res = addPlayer(form.elements.name.value);
    if (res.error) {
      await alertBox(esc(res.error));
      return;
    }
    wiz.sel.push(res.player.id);
  },
  async 'ng-start'(el, ctx) {
    const g = GAMES[wiz.type];
    const n = wiz.sel.length;
    if (!g || n < g.min || n > g.max) return;
    data.current = {
      id: uid(),
      type: g.id,
      startedAt: new Date().toISOString(),
      firstDealer: Math.floor(Math.random() * n),
      players: wiz.sel.map((id) => ({ id, name: nameOf(id) })),
      state: g.init(n),
    };
    wiz.type = null;
    save();
    ctx.render();
    window.scrollTo(0, 0);
    if (g.announce) await g.announce(data.current);
    return false;
  },
  async 'game-abandon'() {
    if (!(await confirmBox('Abandonner la partie en cours ? Les scores saisis seront perdus.', { ok: 'Abandonner', danger: true }))) return;
    data.current = null;
    save();
    window.scrollTo(0, 0);
  },
};
