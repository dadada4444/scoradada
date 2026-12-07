// Carte des Aventuriers du Rail – Europe : villes et routes (noms tels qu'imprimés sur le plateau).
// Une route double (deux voies parallèles entre les mêmes villes) n'apparaît qu'une fois avec double: true :
// un même joueur ne peut jamais prendre les deux voies.

/** [ville A, ville B, longueur, double ?] */
const RAW = [
  ['Amsterdam', 'Bruxelles', 1],
  ['Amsterdam', 'Essen', 3],
  ['Amsterdam', 'Frankfurt', 2],
  ['Amsterdam', 'London', 2],
  ['Angora', 'Constantinople', 2],
  ['Angora', 'Erzurum', 3],
  ['Angora', 'Smyrna', 3],
  ['Athina', 'Brindisi', 4],
  ['Athina', 'Sarajevo', 4],
  ['Athina', 'Smyrna', 2],
  ['Athina', 'Sofia', 3],
  ['Barcelona', 'Madrid', 2],
  ['Barcelona', 'Marseille', 4],
  ['Barcelona', 'Pamplona', 2],
  ['Berlin', 'Danzig', 4],
  ['Berlin', 'Essen', 2],
  ['Berlin', 'Frankfurt', 3, true],
  ['Berlin', 'Warszawa', 4, true],
  ['Berlin', 'Wien', 3],
  ['Brest', 'Dieppe', 2],
  ['Brest', 'Pamplona', 4],
  ['Brest', 'Paris', 3],
  ['Brindisi', 'Palermo', 3],
  ['Brindisi', 'Roma', 2],
  ['Bruxelles', 'Dieppe', 2],
  ['Bruxelles', 'Frankfurt', 2],
  ['Bruxelles', 'Paris', 2, true],
  ['Bucuresti', 'Budapest', 4],
  ['Bucuresti', 'Constantinople', 3],
  ['Bucuresti', 'Kyiv', 4],
  ['Bucuresti', 'Sevastopol', 4],
  ['Bucuresti', 'Sofia', 2],
  ['Budapest', 'Kyiv', 6],
  ['Budapest', 'Sarajevo', 3],
  ['Budapest', 'Wien', 1, true],
  ['Budapest', 'Zagrab', 2],
  ['Cadiz', 'Lisboa', 2],
  ['Cadiz', 'Madrid', 3],
  ['Constantinople', 'Sevastopol', 4],
  ['Constantinople', 'Smyrna', 2],
  ['Constantinople', 'Sofia', 3],
  ['Danzig', 'Riga', 3],
  ['Danzig', 'Warszawa', 2],
  ['Dieppe', 'London', 2, true],
  ['Dieppe', 'Paris', 1],
  ['Edinburgh', 'London', 4, true],
  ['Erzurum', 'Sevastopol', 4],
  ['Erzurum', 'Sochi', 3],
  ['Essen', 'Frankfurt', 2],
  ['Essen', 'København', 3, true],
  ['Frankfurt', 'München', 2],
  ['Frankfurt', 'Paris', 3, true],
  ['Kharkov', 'Kyiv', 4],
  ['Kharkov', 'Moskva', 4],
  ['Kharkov', 'Rostov', 2],
  ['København', 'Stockholm', 3, true],
  ['Kyiv', 'Smolensk', 3],
  ['Kyiv', 'Warszawa', 4],
  ['Kyiv', 'Wilno', 2],
  ['Lisboa', 'Madrid', 3],
  ['Madrid', 'Pamplona', 3, true],
  ['Marseille', 'Pamplona', 4],
  ['Marseille', 'Paris', 4],
  ['Marseille', 'Roma', 4],
  ['Marseille', 'Zürich', 2],
  ['Moskva', 'Petrograd', 4],
  ['Moskva', 'Smolensk', 2],
  ['München', 'Venezia', 2],
  ['München', 'Wien', 3],
  ['München', 'Zürich', 2],
  ['Palermo', 'Roma', 4],
  ['Palermo', 'Smyrna', 6],
  ['Pamplona', 'Paris', 4, true],
  ['Paris', 'Zürich', 3],
  ['Petrograd', 'Riga', 4],
  ['Petrograd', 'Stockholm', 8],
  ['Petrograd', 'Wilno', 4],
  ['Riga', 'Wilno', 4],
  ['Roma', 'Venezia', 2],
  ['Rostov', 'Sevastopol', 4],
  ['Rostov', 'Sochi', 2],
  ['Sarajevo', 'Sofia', 2],
  ['Sarajevo', 'Zagrab', 3],
  ['Sevastopol', 'Sochi', 2],
  ['Smolensk', 'Wilno', 3],
  ['Venezia', 'Zagrab', 2],
  ['Venezia', 'Zürich', 2],
  ['Warszawa', 'Wien', 4],
  ['Warszawa', 'Wilno', 3],
  ['Wien', 'Zagrab', 2],
];

/** Points selon la longueur */
export const POINTS = { 1: 1, 2: 2, 3: 4, 4: 7, 6: 15, 8: 21 };

/** Toutes les routes : { id, a, b, len, pts, double, label } — id = « A – B (n) », unique */
export const MAP_ROUTES = RAW.map(([a, b, len, double = false]) => ({
  id: `${a} – ${b} (${len})`,
  a,
  b,
  len,
  pts: POINTS[len],
  double,
}));

export const ROUTE_BY_ID = new Map(MAP_ROUTES.map((r) => [r.id, r]));

/** Les 47 villes, par ordre alphabétique */
export const CITIES = [...new Set(MAP_ROUTES.flatMap((r) => [r.a, r.b]))].sort((x, y) => x.localeCompare(y, 'fr'));

/** Nom normalisé (sans accents, minuscules) pour comparer des noms écrits un peu différemment */
export const normCity = (v) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const BY_CITIES = new Map(MAP_ROUTES.map((r) => [[normCity(r.a), normCity(r.b)].sort().join('|'), r]));

/** Retrouve une route à partir de deux noms de villes (dans n'importe quel ordre), ou null si elle n'existe pas */
export const findRoute = (a, b) => BY_CITIES.get([normCity(a), normCity(b)].sort().join('|')) || null;

/** Routes partant d'une ville */
export const routesOf = (city) => MAP_ROUTES.filter((r) => r.a === city || r.b === city);

// ---------- Réseau d'un joueur ----------

function graphOf(ids) {
  const edges = ids.map((id) => ROUTE_BY_ID.get(id)).filter(Boolean);
  const adj = new Map();
  edges.forEach((r, k) => {
    [r.a, r.b].forEach((c) => {
      if (!adj.has(c)) adj.set(c, []);
      adj.get(c).push(k);
    });
  });
  const other = (k, city) => (edges[k].a === city ? edges[k].b : edges[k].a);
  return { edges, adj, other };
}

/**
 * Plus long chemin continu (règle du jeu : on ne repasse pas deux fois par la même route,
 * mais on peut repasser par une ville). Renvoie { len (en wagons), cities: [...], edges: [indices] }.
 */
export function longestPath(ids, maxSteps = 300000) {
  const { edges, adj, other } = graphOf(ids);
  const used = edges.map(() => false);
  let best = { len: 0, cities: [], edgeIds: [] };
  let steps = 0;
  const cities = [];
  const path = [];
  const dfs = (city, len) => {
    if (len > best.len) best = { len, cities: [...cities], edgeIds: path.map((k) => edges[k].id) };
    if (++steps > maxSteps) return;
    for (const k of adj.get(city) || []) {
      if (used[k]) continue;
      used[k] = true;
      const nxt = other(k, city);
      cities.push(nxt);
      path.push(k);
      dfs(nxt, len + edges[k].len);
      cities.pop();
      path.pop();
      used[k] = false;
    }
  };
  for (const start of adj.keys()) {
    cities.length = 0;
    cities.push(start);
    dfs(start, 0);
  }
  return best;
}

/**
 * Range les routes d'un joueur dans l'ordre où elles se suivent sur le plateau :
 * un bloc par réseau (routes reliées entre elles), en commençant par le plus long chemin.
 * Renvoie [{ wagons, steps: [{ id, from, to, len, pts }] }], le plus gros réseau d'abord.
 */
export function chainOrder(ids) {
  const { edges, adj, other } = graphOf(ids);
  const main = new Set(longestPath(ids).edgeIds);
  const used = edges.map(() => false);
  const blocks = [];
  const visit = (city, steps) => {
    const ks = (adj.get(city) || []).filter((k) => !used[k]);
    // d'abord la suite du plus long chemin, puis les routes les plus longues
    ks.sort((x, y) => (main.has(edges[y].id) - main.has(edges[x].id)) || edges[y].len - edges[x].len);
    for (const k of ks) {
      if (used[k]) continue;
      used[k] = true;
      const nxt = other(k, city);
      steps.push({ id: edges[k].id, from: city, to: nxt, len: edges[k].len, pts: edges[k].pts });
      visit(nxt, steps);
    }
  };
  const startOf = (k) => {
    // départ : bout du plus long chemin, sinon une ville en bout de ligne (une seule route)
    const ends = [edges[k].a, edges[k].b];
    return ends.find((c) => (adj.get(c) || []).length === 1) || ends[0];
  };
  const lp = longestPath(ids);
  const order = edges.map((_, k) => k).sort((x, y) => main.has(edges[y].id) - main.has(edges[x].id));
  for (const k of order) {
    if (used[k]) continue;
    const steps = [];
    const start = main.has(edges[k].id) && lp.cities.length ? lp.cities[0] : startOf(k);
    visit(start, steps);
    if (!steps.length) {
      used[k] = true;
      steps.push({ id: edges[k].id, from: edges[k].a, to: edges[k].b, len: edges[k].len, pts: edges[k].pts });
    }
    blocks.push({ wagons: steps.reduce((s, x) => s + x.len, 0), steps });
  }
  return blocks.sort((x, y) => y.wagons - x.wagons);
}
