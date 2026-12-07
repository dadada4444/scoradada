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
