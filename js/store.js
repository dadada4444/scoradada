// Stockage local (sur le téléphone) de toutes les données de l'appli.
const KEY = 'scoradada:v1';

const blank = () => ({ players: [], games: [], current: null });

function load() {
  if (typeof localStorage === 'undefined') return blank();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') return { ...blank(), ...obj };
    }
  } catch (e) {
    console.warn('Lecture des données impossible', e);
  }
  return blank();
}

/** Données de l'appli : { players, games, current } */
export const data = load();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {
    console.error(e);
    alert("Impossible d'enregistrer les données sur ce téléphone.");
  }
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Ajoute un joueur. Retourne { player } ou { error }. */
export function addPlayer(rawName) {
  const name = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!name) return { error: 'Le nom est vide.' };
  if (data.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    return { error: `« ${name} » existe déjà.` };
  }
  const player = { id: uid(), name };
  data.players.push(player);
  save();
  return { player };
}

/** Remplace toutes les données (restauration d'une sauvegarde). */
export function replaceAll(obj) {
  data.players = obj.players;
  data.games = obj.games;
  data.current = obj.current ?? null;
  save();
}

// Demande au navigateur de ne pas effacer nos données en cas de manque de place.
try {
  navigator.storage?.persist?.().catch(() => {});
} catch { /* rien */ }
