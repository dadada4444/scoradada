// Page « Joueurs » : ajout / suppression, sauvegarde et restauration des données.
import { data, save, addPlayer, replaceAll } from '../store.js';
import { esc, avatar, alertBox, confirmBox } from '../ui.js';

export function render() {
  const list = [...data.players].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const wins = (id) => data.games.filter((g) => g.winners.includes(id)).length;

  return `<section class="panel">
      <h2>Joueurs</h2>
      <form class="add-row" data-form="player-add" autocomplete="off">
        <label class="sr-only" for="new-player">Nom du joueur</label>
        <input id="new-player" name="name" maxlength="24" placeholder="Nom du joueur">
        <button class="btn primary" type="submit">Ajouter</button>
      </form>
      ${
        list.length
          ? `<ul class="list">${list
              .map(
                (p) => `<li class="list-item">
                  ${avatar(p.name)}
                  <span class="grow"><strong>${esc(p.name)}</strong></span>
                  <span class="muted small">${wins(p.id)} 🏆</span>
                  <button type="button" class="icon-btn danger" data-act="player-del" data-id="${p.id}" aria-label="Supprimer ${esc(p.name)}">🗑</button>
                </li>`,
              )
              .join('')}</ul>
            <p class="muted small">${list.length} joueur${list.length > 1 ? 's' : ''}</p>`
          : '<p class="empty">Aucun joueur pour l’instant. Ajoute les membres de ta tablée !</p>'
      }
    </section>

    <section class="panel">
      <h3>💾 Sauvegarde</h3>
      <p class="muted small">Les données sont enregistrées uniquement sur ce téléphone. Exporte-les de temps en temps pour ne rien perdre (ou pour les transférer sur un autre appareil).</p>
      <div class="row">
        <button type="button" class="btn" data-act="backup-export">⬇️ Exporter</button>
        <label class="btn">⬆️ Importer<input type="file" accept="application/json,.json" data-change="backup-import" hidden></label>
      </div>
    </section>`;
}

export const actions = {
  async 'player-add'(form) {
    const res = addPlayer(form.elements.name.value);
    if (res.error) await alertBox(esc(res.error));
  },
  async 'player-del'(el) {
    const p = data.players.find((x) => x.id === el.dataset.id);
    if (!p) return;
    if (!(await confirmBox(`Supprimer <strong>${esc(p.name)}</strong> ? Ses parties restent dans l’historique.`, { ok: 'Supprimer', danger: true }))) return;
    data.players = data.players.filter((x) => x.id !== p.id);
    save();
  },
  'backup-export'() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `scoradada-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return false;
  },
  async 'backup-import'(input) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (!Array.isArray(obj.players) || !Array.isArray(obj.games)) throw new Error('format');
      if (!(await confirmBox(`Remplacer les données actuelles par la sauvegarde (${obj.players.length} joueurs, ${obj.games.length} parties) ?`, { ok: 'Remplacer', danger: true }))) return;
      replaceAll(obj);
      await alertBox('Sauvegarde restaurée ✅', 'Import');
    } catch {
      await alertBox('Ce fichier n’est pas une sauvegarde ScoraDada valide.');
    }
  },
};
