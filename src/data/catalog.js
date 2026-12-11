// Catálogo: lo que usan las páginas (AGENTS.md · Datos: los componentes reciben
// datos, no consultan). Carga el catálogo una vez (source.js: Typesense o el
// ejemplo) y resuelve en memoria listados, filtros, fichas, comparativa,
// búsqueda y navegación (decisiones.md, 2026-10-02 · Listados: una sola consulta).
//
//   import { listProducts, getProduct } from '../data/catalog.js';
//   const { cards, count } = await listProducts({ environment: 'Exterior', filters: { potencia: ['12W'] } });
//
// Forma del catálogo:
//   collection: { id, name, intro, description, images: { menu, studio, studioOn, context, contextOn, gallery[], description, inspiration[] } }
//   group: { id, name, family, collection, productType, hasDefault, menuImage, categories[{ environment, application }], environment[], application, variantAttributes[],
//            story, inspiration, video, images: { ambient[], description, inspiration }, specs: { campo: valor },
//            variants: [{ sku, isDefault, description, attributes: { campo: valor },
//                         images: { main, studio, studioOn, context, contextOn, gallery[], galleryOn[] },
//                         downloads: { ies, cad, manual, fotometria } }] }
// specs vale para todas las variantes del grupo; attributes de la variante pisa o completa.

import { loadSource, loadGroupDetails } from './source.js';
import { ATTRIBUTES, DOWNLOAD_FILTERS, FIELD_TIPS, TABLE_COLUMNS, attributeInfo, fieldHelp, specSections, specValue, tableValues } from './attributes.js';
import { variantOptions, findVariant, choose, compareValues } from './variants.js';
import { normalize, queryWords, matchWords } from './text.js';
import { finishImage } from './finishes.js';
import { recommendedRank } from './recommended.js';

let pending = null;

/** El catálogo, cargado una sola vez por página. */
export function loadCatalog() {
  pending ??= loadSource().then(index);
  pending.catch(() => (pending = null)); // un error permite reintentar
  return pending;
}

function index({ collections, groups, withDetails }) {
  const collectionById = new Map(collections.map((c) => [c.id, c]));
  for (const group of groups) link(group, collectionById);
  return { collections, groups, collectionById, groupById: new Map(groups.map((g) => [g.id, g])), withDetails };
}

function link(group, collectionById) {
  group.collectionData = collectionById.get(group.collection) ?? null;
  for (const variant of group.variants) variant.values = { ...group.specs, ...variant.attributes };
  group.defaultVariant = group.variants.find((v) => v.isDefault) ?? group.variants[0];
}

// Detalle de un grupo (descripción, descargas, fotos y textos de la ficha): una
// consulta por grupo, filtrada por los SKU de sus variantes (un grupo puede reunir
// varios product_name). Se vuelca sobre el mismo objeto del
// catálogo para que lo que ya lo referencia (cards, colección) siga igual.
const detailed = new Map();

function ensureDetails(group) {
  if (!detailed.has(group.id)) {
    const request = (async () => {
      const catalog = await loadCatalog();
      Object.assign(group, catalog.withDetails(group.id, await loadGroupDetails(group.variants.map((v) => v.sku))));
      link(group, catalog.collectionById);
      return group;
    })();
    detailed.set(group.id, request);
    request.catch(() => detailed.delete(group.id)); // un error permite reintentar
  }
  return detailed.get(group.id);
}

// Nombre de una variante: «Daö Doble» dentro del grupo «Daö». Un grupo con un solo
// product_name usa el suyo. Lo usan la comparativa, el buscador, Descargas y la ficha técnica.
const variantName = (group, variant) => (group.variantNames && variant?.name ? variant.name : group.name);

// ── URLs (docs/urls.md) ──────────────────────────────────────────────
// Slug de la ficha: el SKU en minúsculas, como lo guarda Webflow
// (`HOSHI-E-12W-15G-B-WW` → `hoshi-e-12w-15g-b-ww`).
export const skuSlug = (sku) => encodeURIComponent(String(sku ?? '').trim().toLowerCase());
export const productHref = (_groupId, sku) => `/arq/producto/${skuSlug(sku)}`;
// La página de la colección (sin links entrantes desde 2026-10-23: docs/archivo/todas-las-colecciones.md)
export const collectionHref = (id) => `/arq/coleccion/${encodeURIComponent(id)}`;
export const compareHref = (skus) => `/arq/comparativa?sku=${skus.map(encodeURIComponent).join(',')}`;

// ── Filtros ──────────────────────────────────────────────────────────
const hasValue = (value) => value !== undefined && value !== null && String(value).trim() !== '';

/** ¿La variante cumple los filtros { campo: [valores] }? (O dentro de un campo, Y entre campos.) */
function variantMatches(variant, filters) {
  return Object.entries(filters).every(([field, values]) => !values?.length || values.includes(variant.values[field]));
}

/** Primera variante del grupo que cumple (first si cumple; si no, la predeterminada). */
function matchingVariant(group, filters, first = group.defaultVariant) {
  const ordered = [first, group.defaultVariant, ...group.variants].filter((v, i, all) => all.indexOf(v) === i);
  return ordered.find((variant) => variantMatches(variant, filters)) ?? null;
}

// Macrofamilia de la hoja (mismo criterio que Interior y Exterior). Sus links
// son las subfamilias. product_type en esas filas suele venir vacío.
export const LAMPS_ENVIRONMENT = 'Lámparas y Artefactos';

// Rutas viejas de las tres categorías (/arq/interior…). Los links van a
// /arq/productos?environment= (docs/urls.md); si una de estas páginas existe en
// Webflow con el embed de Productos, igual lista su categoría.
export const CATEGORY_PATHS = [
  ['interior', 'Interior'],
  ['exterior', 'Exterior'],
  ['lamparas-y-artefactos', LAMPS_ENVIRONMENT],
];

export const categoryHref = ({ environment, application, productType, collection, family } = {}) => {
  const params = new URLSearchParams();
  if (environment) params.set('environment', environment);
  if (application) params.set('application', application);
  if (productType) params.set('product_type', productType);
  if (collection) params.set('collection', collection);
  if (family) params.set('family', family);
  const query = params.toString();
  return `/arq/productos${query ? `?${query}` : ''}`;
};

/** Nombre de categoría si la URL es /arq/interior, /exterior o /lamparas-y-artefactos. */
export function categoryFromPath(pathname) {
  const slug = decodeURIComponent(pathname).replace(/\/$/, '').match(/^\/arq\/([^/]+)$/)?.[1];
  return CATEGORY_PATHS.find(([id]) => id === slug)?.[1] ?? null;
}

// Qué productos se listan (Productos, categorías y navegación): los que tienen SKU
// predeterminado marcado en la base (is_group_default), una card por grupo. Sin
// product_type en la categoría, solo Luminarias: las colecciones no son productos
// y los accesorios quedan afuera. Lámparas y artefactos se listan en su
// macrofamilia, no en el listado general; una luminaria que además está en
// Lámparas y Artefactos (Daö) se lista en las dos. La búsqueda (?q=) y «Explora la
// colección» piden solo el SKU predeterminado; las fichas abiertas por URL no usan
// esta regla. category: { productType, environment }.
const isListed = (group, category = {}) => {
  if (!group.hasDefault) return false;
  if (category.productType) return true;
  if (group.environment.includes(LAMPS_ENVIRONMENT) && category.environment === LAMPS_ENVIRONMENT) return true;
  if (isLampsOnly(group)) return false;
  return group.productType === 'Luminaria';
};

const isLampsOnly = (group) => group.environment.length > 0 && group.environment.every((env) => env === LAMPS_ENVIRONMENT);

// ¿Algún par macrofamilia › subfamilia del grupo coincide con la categoría?
const inPair = (group, environment, application) =>
  group.categories.some((c) => (!environment || c.environment === environment) && (!application || c.application === application));

// Subfamilias de una macrofamilia, en el orden de la base
const applicationsOf = (groups, environment) => [...new Set(groups.flatMap((g) => g.categories.filter((c) => c.environment === environment).map((c) => c.application)).filter(Boolean))];

function inCategory(group, { environment, application, productType, collection, family } = {}) {
  if ((environment || application) && !inPair(group, environment, application)) return false;
  if (productType && group.productType !== productType) return false;
  if (collection && group.collection !== collection) return false;
  if (family && normalize(group.family) !== normalize(family)) return false;
  return true;
}

const activeFilters = (filters = {}) => Object.fromEntries(Object.entries(filters).filter(([, v]) => v?.length));

/**
 * Filas del filter-panel para un conjunto de grupos: [{ name, label, options:
 * [{ value, count }] }]. count: grupos con alguna variante con ese valor.
 * Los filtros salen de los datos (decisiones.md, 2026-10-21 · Filtros de
 * Productos según los datos): es filtro todo campo técnico (ATTRIBUTES, en ese
 * orden) con al menos dos valores en la categoría, salvo los marcados
 * filter: false.
 */
const FILTER_FIELDS = Object.keys(ATTRIBUTES).filter((field) => ATTRIBUTES[field].filter !== false);

function filterRows(groups) {
  return FILTER_FIELDS.map((field) => {
    const counts = new Map();
    for (const group of groups) {
      for (const value of new Set(group.variants.map((v) => v.values[field]).filter(hasValue))) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    const options = [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => String(a.value).localeCompare(String(b.value), 'es', { numeric: true }));
    return { name: field, label: attributeInfo(field).label, options };
  }).filter((row) => row.options.length > 1);
}

/**
 * Opciones que todavía dan resultados con los filtros marcados, con cuántas
 * cards daría cada una: { campo: { valor: cantidad } }. Un valor cuenta una
 * card si alguna de sus variantes lo tiene y cumple los filtros de los otros
 * campos (en el mismo campo se suman). El panel oculta las que no están y
 * muestra la cantidad al lado de cada una (decisiones.md, 2026-10-22 ·
 * Filtros que no aplican · Cantidad por opción).
 */
function availableValues(groups, active) {
  const available = {};
  for (const field of FILTER_FIELDS) {
    const others = { ...active };
    delete others[field];
    const cards = new Map(); // valor → Set de cards
    for (const group of groups) {
      for (const variant of group.variants) {
        const value = variant.values[field];
        if (!hasValue(value) || !variantMatches(variant, others)) continue;
        if (!cards.has(value)) cards.set(value, new Set());
        cards.get(value).add(group);
      }
    }
    available[field] = Object.fromEntries([...cards].map(([value, set]) => [value, set.size]));
  }
  return available;
}

// ── Cards ────────────────────────────────────────────────────────────
function meta(group) {
  if (group.productType && group.productType !== 'Luminaria') return group.productType;
  // Las macrofamilias de su subfamilia principal: «Interior · Embutir» (Daö no suma Lámparas y Artefactos)
  const environments = group.categories.filter((c) => c.application === group.application).map((c) => c.environment);
  return [environments.join(' · '), group.application].filter(Boolean).join(' · ');
}

// Acabados de la card (Show finishes): valores únicos de los campos con
// control 'swatches' (attributes.js) entre las variantes del grupo, cada uno con
// su imagen: { name, src }. src sale de finishes.js (nombre + familia del grupo)
// y es null si el acabado no tiene imagen (docs/acabados.md).
const FINISH_FIELDS = Object.keys(ATTRIBUTES).filter((field) => ATTRIBUTES[field].control === 'swatches');
const finishNames = (group) => [...new Set(group.variants.flatMap((v) => FINISH_FIELDS.map((field) => v.values[field])).filter(hasValue))];
// Orden en la card: negro, blanco, terracota, verde y después el resto (en el
// orden en que vienen). «Negro satinado» cuenta como negro.
const FINISH_ORDER = ['negro', 'blanco', 'terracota', 'verde'];
const finishRank = (name) => {
  const base = String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().split(/\s+/)[0];
  const rank = FINISH_ORDER.indexOf(base);
  return rank === -1 ? FINISH_ORDER.length : rank;
};
const byFinishOrder = (list) => list.map((finish, i) => [finish, i]).sort((a, b) => finishRank(a[0].name) - finishRank(b[0].name) || a[1] - b[1]).map(([finish]) => finish);
const finishes = (group) => byFinishOrder(finishNames(group).map((name) => ({ name, src: finishImage(name, group.family) })));

// Acabado de una variante (el primer campo de acabado con valor)
const finishOf = (variant) => FINISH_FIELDS.map((field) => variant.values[field]).find(hasValue);

// Variante que muestra la card sin que nadie haya elegido una (sin filtros ni
// SKU buscado): la del primer acabado en el orden de la card (negro primero),
// con la predeterminada del grupo antes que las demás de ese acabado. Con
// filtros, la primera que los cumple en ese mismo orden. null si ninguna.
function firstFinishVariant(group, active = {}) {
  const rank = (variant) => finishRank(finishOf(variant) ?? '');
  const ordered = [group.defaultVariant, ...group.variants]
    .filter((v, i, all) => all.indexOf(v) === i)
    .map((v, i) => [v, i])
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1])
    .map(([v]) => v);
  return ordered.find((variant) => variantMatches(variant, active)) ?? null;
}

// Acabados elegibles de la card de producto: cada acabado con lo que cambia al
// elegirlo (SKU, link y las cuatro fotos de la variante de ese acabado) y cuál
// es el que se ve (selected). La variante de cada acabado es la que se ve si ya
// tiene ese acabado, si no la predeterminada o la primera que lo tiene,
// prefiriendo las que cumplen los filtros activos. Con un solo acabado no hay
// nada que elegir: queda la lista simple.
function finishOptions(group, shown, active = {}) {
  const list = finishes(group);
  if (list.length < 2) return list;
  return list.map((finish) => {
    const own = [shown, group.defaultVariant, ...group.variants].filter((v, i, all) => all.indexOf(v) === i && finishOf(v) === finish.name);
    // Entre las de ese acabado, primero las que comparten con la que se ve los demás atributos
    // de variante (Doble en negro → Doble en blanco, no Simple), y a igual cantidad el orden de antes.
    const shape = (v) => group.variantAttributes.filter((field) => !FINISH_FIELDS.includes(field) && v.values[field] === shown.values[field]).length;
    const closest = own.map((v, i) => [v, i]).sort((a, b) => shape(b[0]) - shape(a[0]) || a[1] - b[1]).map(([v]) => v);
    const variant = closest.find((v) => variantMatches(v, active)) ?? closest[0];
    const images = pick(variant.images);
    return {
      ...finish,
      selected: finishOf(shown) === finish.name,
      sku: variant.sku,
      href: productHref(group.id, variant.sku),
      temperature: temperatureOf(variant),
      image: images.studio ?? null,
      imageHover: images.studioOn ?? images.context ?? images.contextOn ?? null,
      imageLit: images.studioOn ?? null,
      imageHoverLit: images.contextOn ?? images.studio ?? null,
    };
  });
}

// Las fotos son de la variante que muestra la card; sin fotos propias, la card
// muestra el fondo neutro con el nombre (ver variantDetails).
function productCard(group, variant = firstFinishVariant(group) ?? group.defaultVariant, active = {}) {
  const images = pick(variant.images);
  return {
    id: group.id,
    sku: variant.sku,
    name: group.name,
    meta: meta(group),
    specs: specs(group, variant),
    temperature: temperatureOf(variant),
    finishes: finishOptions(group, variant, active),
    href: productHref(group.id, variant.sku), // la URL siempre lleva el SKU, también el predeterminado
    // Reposo: hero (img_main). Hover sin Iluminar: hero encendido (img_main_on); con Iluminar:
    // ambiente 1 encendido (img_ambient_1_on). Vale donde se use la card (docs/decisiones.md,
    // 2026-10-16 · Hover de product-card). Sin hero encendido, el hover cae al ambiente 1.
    family: group.family,
    image: images.studio ?? null,
    imageHover: images.studioOn ?? images.context ?? images.contextOn ?? null,
    imageLit: images.studioOn ?? null,
    // Con Iluminar: contexto encendido; sin él, la contraria: la principal apagada.
    imageHoverLit: images.contextOn ?? images.studio ?? null,
  };
}

// Cards de un grupo en un listado o colección: una por cada SKU marcado con is_group_default (el producto
// «viene en» otros tamaños o potencias). Con varios product_name en el grupo, cada card lleva el
// de su SKU («Hoshi Mesa»). Con un solo marcado, o ninguno, la card de siempre.
function markedCards(group, active = {}) {
  const marked = group.variants.filter((v) => v.listed);
  if (marked.length < 2) {
    const variant = firstFinishVariant(group, active);
    return variant ? [productCard(group, variant, active)] : [];
  }
  const shown = [...new Set(marked.map((v) => matchingVariant(group, active, v)).filter(Boolean))];
  // Lo que distingue a las cards (sin acabados): la potencia, si cambia entre ellas, va en el
  // nombre («Hoshi 7W»). Debajo, los demás atributos por los que ese producto cambia (ángulo…),
  // como rango entre las variantes que comparten su potencia: «24° – 60°».
  const fields = [...new Set([...group.variantAttributes, 'potencia', 'angulo_apertura'])].filter((field) => !FINISH_FIELDS.includes(field) && field !== 'modelo');
  const differs = (field, variants) => new Set(variants.map((v) => v.values[field]).filter(hasValue)).size > 1;
  const lead = fields.includes('potencia') && differs('potencia', shown) ? 'potencia' : fields.find((field) => differs(field, shown));
  // De menor a mayor por lo que lleva el nombre (potencia…); sin número, por el texto
  if (lead) shown.sort((a, b) => numberOf(a.values[lead]) - numberOf(b.values[lead]) || String(a.values[lead]).localeCompare(String(b.values[lead]), 'es', { numeric: true }));
  return shown.map((variant) => {
    const card = productCard(group, variant, active);
    const named = group.variantNames && variant.name;
    const siblings = lead ? group.variants.filter((v) => v.values[lead] === variant.values[lead]) : group.variants;
    return {
      ...card,
      name: named ? variant.name : [group.name, lead && variant.values[lead]].filter(hasValue).join(' '),
      specs: cardSpecs(siblings, variant, lead ? [lead] : []),
    };
  });
}

const pick = (object = {}) => Object.fromEntries(Object.entries(object).filter(([, v]) => hasValue(v) && (!Array.isArray(v) || v.length)));

// ── Listados ─────────────────────────────────────────────────────────
// Orden del listado sin búsqueda: los grupos de una misma colección (o, sin ella,
// de la misma familia) juntos, en el orden en que aparece cada una en los datos.
// Interior sigue INTERIOR_ORDER (cada nombre abarca sus variantes: «Mini Kai»
// incluye «Mini Kai Rounded»); las que no están van después. En Exterior, Daö va
// casi al final, y después Tori Jardín y Tori Visera (esta, la última). En
// Lámparas y Artefactos, primero los artefactos (Daö, como viene) y al final las
// lámparas (subfamilia Lámpara), en PAR11_ORDER.
const INTERIOR_ORDER = ['fuji', 'hoshi', 'ugoki', 'afo', 'douli', 'mini kai', 'nami', 'dao', 'sen'];
const LAST_FAMILY = 'dao';
const LAST_GROUPS = ['tori jardin', 'tori visera'];

const interiorRank = (key) => {
  const index = INTERIOR_ORDER.findIndex((entry) => key === entry || key.startsWith(`${entry} `));
  return index === -1 ? INTERIOR_ORDER.length : index;
};

// Orden de los productos de una misma familia (listado, ?family= y «Explora la
// colección»): el de embutir, el de aplicar, el redondo y el redondo de aplicar
// (Mini Kai, Mini Kai Aplicar, Mini Kai Round, Mini Kai Round Aplicar). Se lee del
// nombre; los demás empatan en 0 y siguen el orden de los datos. Daö sigue
// DAO_ORDER y Par 11, PAR11_ORDER (el frente es un accesorio del Cerámico: va
// después); los que no están (Daö Deepframe) van al final.
const DAO_ORDER = ['dao', 'dao trimless', 'dao pinhole', 'dao cabezal', 'dao cabezal direccionable'];
const PAR11_ORDER = ['par11 dim to warm', 'par11 ceramico', 'frente par11 ceramico'];
const FAMILY_ORDER = { [LAST_FAMILY]: DAO_ORDER, 'par 11': PAR11_ORDER };
const variantRank = (group) => {
  const name = normalize(group.name).trim();
  const order = FAMILY_ORDER[normalize(group.family)];
  if (order) {
    const index = order.indexOf(name);
    return index === -1 ? order.length : index;
  }
  return (/\bround/.test(name) ? 2 : 0) + (/\bapli(car|que)\b/.test(name) ? 1 : 0);
};

function byCollection(groups) {
  // «Mini Kai Round» va con Mini Kai: la clave ignora el «Round» final
  const key = (group) => normalize(group.collection || group.family || group.name).replace(/\s+round(ed)?$/, '');
  // Primero Interior y después Exterior (un grupo en los dos va con Interior); las lámparas, al final
  const space = (group) => (group.environment.includes('Interior') ? 0 : group.environment.includes('Exterior') ? 1 : group.application === 'Lámpara' ? 3 : 2);
  const tail = (group) => {
    if (space(group) === 0) return interiorRank(key(group));
    const own = LAST_GROUPS.indexOf(normalize(group.name));
    if (own >= 0) return 2 + own;
    return normalize(group.family) === LAST_FAMILY || normalize(group.collection) === LAST_FAMILY ? 1 : 0;
  };
  const order = new Map();
  for (const group of groups) if (!order.has(key(group))) order.set(key(group), order.size);
  return [...groups].sort((a, b) => space(a) - space(b) || tail(a) - tail(b) || order.get(key(a)) - order.get(key(b)) || variantRank(a) - variantRank(b));
}

/**
 * Listado de Productos: una card por grupo. category: { environment,
 * application, productType, collection, family }. filters: { campo: [valores] }.
 * query: texto de la búsqueda (?q=), con el criterio de searchProducts.
 * Devuelve { cards, count, filters: filas del filter-panel de la categoría
 * (y de la búsqueda), available: { campo: { valor: cards } } de las opciones
 * que dan resultados con `filters` }.
 */
export async function listProducts({ filters, query, ...category } = {}) {
  const { groups } = await loadCatalog();
  const words = queryWords(query ?? '');
  const found = new Map();
  for (const group of groups) {
    if (!inCategory(group, category)) continue;
    if (!words.length && !isListed(group, category)) continue;
    const match = words.length ? searchMatch(group, words) : { variant: group.defaultVariant, bySku: false };
    if (match) found.set(group, match);
  }
  // Con búsqueda, primero los que coinciden tal cual y después los con errores de tipeo
  const scope = [...found.keys()].sort((a, b) => Number(found.get(a).typo) - Number(found.get(b).typo));
  if (!words.length) scope.splice(0, scope.length, ...byCollection(scope));
  const active = activeFilters(filters);
  const withFilters = Object.keys(active).length > 0;
  const cards = scope.flatMap((group) => {
    const match = found.get(group);
    // Sin SKU buscado, la card arranca en el primer acabado (negro)
    if (match.bySku) {
      const variant = matchingVariant(group, active, match.variant);
      return variant ? [productCard(group, variant, active)] : [];
    }
    // Sin búsqueda: una card por cada SKU marcado con is_group_default (en la colección y en el listado general)
    if (!words.length) {
      const several = markedCards(group, active);
      if (several.length > 1) return several;
    }
    const variant = firstFinishVariant(group, active);
    return variant ? [productCard(group, variant, active)] : [];
  });
  return demoListing({ cards, count: cards.length, filters: filterRows(scope), available: availableValues(scope, active) });
}

/**
 * Familias que se listan: una por `familia` de las luminarias, en orden
 * alfabético. Lámparas y artefactos no entran (se ven en su macrofamilia).
 * Devuelve [{ name, groups }].
 */
function listedFamilies(groups) {
  const byName = new Map();
  for (const group of groups) {
    if (!isListed(group)) continue;
    const name = group.family.trim();
    if (!name) continue;
    const key = normalize(name);
    if (!byName.has(key)) byName.set(key, { name, groups: [] });
    byName.get(key).groups.push(group);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base', numeric: true }));
}

// Colecciones que inspiran (Home). El orden es este, no el alfabético.
// La comparación ignora tildes: Dao encuentra «Daö».
const FEATURED_FAMILIES = ['Yoru', 'Afo', 'Sento', 'Hoshi', 'Kanu', 'Koen'];

// Cómo se escriben en la tira. El link sigue usando el nombre de la base.
const FEATURED_LABELS = { hoshi: 'Höshi', koen: 'Köen' };

// Foto elegida para la tira. El resto usa el ambiente 1 del primer grupo.
const FEATURED_IMAGES = {
  yoru: 'https://d1zltvqju4u8ql.cloudfront.net/fit-in/1000x1000/MACROLED/ARQ/imagenes/productos/YORU%20WEB_0002s_0001_YORU-J-8W-N-WW_AMBIENT_1_ON.webp',
  afo: 'https://d1zltvqju4u8ql.cloudfront.net/fit-in/1000x1000/MACROLED/ARQ/imagenes/productos/afo.jpg',
  sento: 'https://d1zltvqju4u8ql.cloudfront.net/fit-in/1000x1000/MACROLED/ARQ/imagenes/productos/SENTO-J-520-12W-N-WW_AMBIENT_ON.webp',
  hoshi: 'https://d1zltvqju4u8ql.cloudfront.net/fit-in/filters:format(webp)/MACROLED/ARQ/imagenes/productos/HOSHI-E-7W-15G-B_AMBIENT_1_ON.png',
  kanu: 'https://d1zltvqju4u8ql.cloudfront.net/fit-in/MACROLED/ARQ/imagenes/productos/KANU-J-500-12W-N-WW_AMBIENT_3_ON.webp',
  koen: 'https://d1zltvqju4u8ql.cloudfront.net/fit-in/1000x1000/MACROLED/ARQ/imagenes/productos/KOEN-P-20W-N-WW_HERO_AMBIENT_3_ON.webp',
};

// Encuadre de la foto en la tira. Sin entrada, queda centrada.
const FEATURED_FOCUS = { hoshi: 'top', afo: 'bottom' };

function usualName(groups) {
  const counts = new Map();
  for (const group of groups) {
    const name = group.family.trim();
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * Familias destacadas de la Home (collection-index), en el orden de
 * FEATURED_FAMILIES. Foto: ambiente 1 del primer grupo; sin ella, la de
 * estudio. Yoru, Afo, Sento, Hoshi, Kanu y Koen usan la foto de FEATURED_IMAGES. El link abre el listado de
 * esa familia. El menú sigue listando
 * todas, en orden alfabético.
 */
export async function getFamilies() {
  const { groups } = await loadCatalog();
  const byKey = new Map(listedFamilies(groups).map((family) => [normalize(family.name), family]));
  return FEATURED_FAMILIES.flatMap((wanted) => {
    const key = normalize(wanted);
    const family = byKey.get(key);
    const chosen = FEATURED_IMAGES[key] ?? null;
    if (!family) {
      if (!chosen) {
        console.warn(`[arq] collection-index: no hay familia «${wanted}»`);
        return [];
      }
      return [{ name: FEATURED_LABELS[key] ?? wanted, href: categoryHref({ family: wanted }), image: chosen, focus: FEATURED_FOCUS[key] ?? null }];
    }
    // Si la misma familia está escrita de dos formas (Dao y Daö), el link usa la más usada.
    const dataName = usualName(family.groups);
    const name = FEATURED_LABELS[key] ?? dataName;
    const images = pick(family.groups[0].defaultVariant.images);
    const image = FEATURED_IMAGES[normalize(wanted)] ?? images.context ?? images.studio ?? null;
    const focus = FEATURED_FOCUS[normalize(wanted)] ?? null;
    return [{ name, href: categoryHref({ family: dataName }), image, focus }];
  });
}

/** Cuántas cards daría un listado con estos filtros (para "Ver N productos"). */
export async function countProducts(options) {
  return (await listProducts(options)).count;
}

// ── Ficha de producto ────────────────────────────────────────────────
// Accesorios compatibles de un producto (id de grupo → ids de grupo): la sección «Accesorio
// compatible» de su ficha. Töri Visera es más un accesorio de Töri Jardín que parte de la colección.
// TODO (datos): hoy está escrito acá; la relación tiene que salir de la base (columna en Sheets), como
// las piezas compatibles del configurador de Daö.
const ACCESSORIES = { 'tori-jardin': ['tori-visera'] };

// Tarjetas de product-card (compatible-products) de los grupos con ese id; los que no existen o no
// tienen SKU predeterminado no se muestran.
const compatibleCards = (ids, groupById) =>
  ids
    .map((id) => groupById.get(id))
    .filter((target) => target?.hasDefault)
    .map((target) => productCard(target));

/** Ficha del grupo que tiene ese SKU. El slug llega en minúsculas desde el CMS. null si no está. */
export async function getProductBySku(slug) {
  let wanted = String(slug ?? '').trim();
  try { wanted = decodeURIComponent(wanted); } catch { /* el slug ya venía decodificado */ }
  wanted = wanted.toLowerCase();
  if (!wanted) return null;
  const { groups } = await loadCatalog();
  const group = groups.find((item) => item.variants.some((variant) => String(variant.sku).trim().toLowerCase() === wanted));
  return group ? getProduct(group.id) : null;
}

/**
 * Ficha de un grupo: { group, collection, variants, variantAttributes,
 * family: cards de las otras familias de la colección, images: { ambient[],
 * description, inspiration[] } (las que no cambian con la variante),
 * glossary: datos de variants-table, files: archivos generales de la barra de
 * la tabla (CAD 2D/3D y Manual) }. null si no existe.
 */
export async function getProduct(groupId) {
  const { groups, groupById } = await loadCatalog();
  const group = groupById.get(groupId);
  if (!group) return null;
  await ensureDetails(group);
  // Explora la colección: los demás productos de su familia (la familia es quien los agrupa, haya o no una
  // fila de colección en la base), con el mismo criterio que los listados
  const familyKey = normalize(group.family ?? '');
  const family = familyKey
    ? groups.filter((g) => g !== group && normalize(g.family ?? '') === familyKey && isListed(g)).sort((a, b) => variantRank(a) - variantRank(b)).map((g) => productCard(g))
    : [];
  const images = group.images ?? {};
  return {
    group,
    collection: group.collectionData,
    variants: group.variants.map((v) => ({ sku: v.sku, isDefault: v === group.defaultVariant, attributes: v.values })),
    variantAttributes: group.variantAttributes,
    // Imagen de cada acabado del grupo por su nombre, para las muestras del
    // configurador: { Negro: 'https://…/acabado-negro-mate.png' }. Sin imagen, no está.
    finishImages: Object.fromEntries(finishes(group).filter((finish) => finish.src).map((finish) => [finish.name, finish.src])),
    // «Accesorio compatible»: tarjetas de search-card (compatible-products) con los grupos de ACCESSORIES
    accessories: compatibleCards(ACCESSORIES[group.id] ?? [], groupById),
    // «Producto compatible»: la relación vista desde el accesorio (Töri Visera → Töri Jardín)
    related: compatibleCards(Object.keys(ACCESSORIES).filter((id) => ACCESSORIES[id].includes(group.id)), groupById),
    family,
    // Solo las imágenes que existen, sin repetidas (decisión 2026-10-02 · Galerías)
    images: {
      ambient: unique(images.ambient),
      description: hasValue(images.description) ? images.description : null,
      inspiration: unique(images.inspiration),
    },
    glossary: glossary(group),
    // La barra de la tabla muestra CAD 2D/3D y Manual (campos `cad` y `manual`
    // de Typesense). No hay archivos por grupo en la base: salen del SKU
    // predeterminado del grupo (is_group_default; sin marca, el primero). Sin
    // valor en ese SKU, el botón no aparece.
    files: downloads(group.defaultVariant).filter((file) => file.type === 'cad' || file.type === 'manual'),
  };
}

const unique = (value) => [...new Set([value ?? []].flat().filter(hasValue))];

// Orden de las filas de variants-table: potencia, después temperatura y después
// acabado (negro primero, como en la card); a igual valor, el orden de la base
// (decisiones.md, 2026-10-29 · Descargas: ordenar por columna).
const compareVariants = (a, b) =>
  compareValues(a.values.potencia, b.values.potencia) ||
  compareValues(a.values.temperatura_color, b.values.temperatura_color) ||
  finishRank(finishOf(a) ?? '') - finishRank(finishOf(b) ?? '');

const byTableOrder = (variants) =>
  variants
    .map((v, i) => [v, i])
    .sort(([a, i], [b, j]) => compareVariants(a, b) || i - j)
    .map(([v]) => v);

/**
 * Columnas de variants-table (TABLE_COLUMNS, en orden): las mismas en la ficha
 * y en Descargas; solo las que algún SKU tiene cargadas.
 */
const tableColumns = (variants) =>
  TABLE_COLUMNS.filter(({ field }) => variants.some((v) => hasValue(v.values[field]))).map(({ field, label, wide }) => ({ key: field, label, wide }));

/**
 * Columnas del glosario de un grupo: las de siempre (TABLE_COLUMNS) y, para que
 * se pueda ver y filtrar por lo mismo que se elige arriba en el hero, una
 * columna por cada campo de VARIANT_ATTRIBUTES que no esté entre ellas (Altura,
 * Módulos, Modelo, Color del lente). Van después de Acabado (o primeras, si no
 * hay Acabado) y también en las tarjetas Mobile (`card`).
 */
function glossaryColumns(group) {
  const columns = tableColumns(group.variants);
  const extra = group.variantAttributes
    .filter((field) => !columns.some((column) => column.key === field) && !TABLE_COLUMNS.some((column) => column.field === field))
    .filter((field) => group.variants.some((v) => hasValue(v.values[field])))
    .map((field) => ({ key: field, label: attributeInfo(field).label, card: true }));
  const at = columns.findIndex((column) => column.key === 'color_carcasa') + 1;
  columns.splice(at, 0, ...extra);
  return columns;
}

/**
 * Datos de variants-table (type product): una fila por SKU del grupo. Un SKU
 * sin foto propia muestra el neutro, sin la del predeterminado (como la
 * galería, decisiones.md 2026-10-07): así se ve qué falta cargar. El tamaño
 * va en mm (la base lo trae en cm).
 */
function glossary(group) {
  return {
    columns: glossaryColumns(group),
    filters: group.variantAttributes.map((key) => ({ key, label: attributeInfo(key).label, swatches: attributeInfo(key).control === 'swatches' })),
    rows: byTableOrder(group.variants).map((v) => ({ sku: v.sku, thumb: v.images?.studio ?? null, attributes: v.values, values: tableValues(v.values) })),
  };
}

/**
 * Página Descargas: variants-table (type catalog) con todos los SKU del catálogo, en el orden
 * de los grupos. Filtros: DOWNLOAD_FILTERS (attributes.js), solo los que
 * tienen al menos dos valores en el catálogo. Sin
 * archivos en la barra: no hay un grupo (decisiones.md, 2026-10-05 · Glosario).
 * search: nombre del producto y de la colección, para el buscador (además del
 * SKU), decisiones.md, 2026-10-06 · Descargas.
 */
/**
 * Nombre corto de un grupo en la tabla de Descargas: el de su colección
 * («Nobu»). Si la colección tiene varios grupos, se suma la aplicación
 * («Kanu Pared», «Kanu Jardín»); si la aplicación no alcanza para
 * distinguirlos (Tori Jardín, Mini Tori Jardín y Tori Visera son los tres
 * Jardín), queda el nombre del grupo. Sin colección (accesorios incluidos),
 * su familia («Mini Kai», «Par 11»); sin familia, el nombre del grupo. El SKU
 * de debajo identifica la variante.
 */
function shortName(group, groups) {
  const collection = group.collectionData?.name;
  if (!collection) return group.family || group.name;
  const siblings = groups.filter((g) => g.collection === group.collection);
  if (siblings.length === 1) return collection;
  const sameApplication = siblings.filter((g) => g.application === group.application);
  return group.application && sameApplication.length === 1 ? `${collection} ${group.application}` : group.name;
}

// Solo `npm run dev` (demo): ?data=worst|empty|one|huge|error cambia los datos
// de Descargas (y ?data=loading|loading-one|loading-empty|loading-error, los
// listados) por los de demo/fixtures/peor-caso.js, para ver la página con el
// peor caso (break-ui). En el build import.meta.env.DEV es false y el bloque no
// llega a dist/.
async function demoData() {
  if (import.meta.env.DEV) {
    const mode = new URLSearchParams(location.search).get('data');
    if (mode && mode !== 'demo') return { mode, fixtures: await import('../../demo/fixtures/peor-caso.js') };
  }
  return null;
}

// Listados (Productos y Colecciones) en la demo: ?data=loading… demora la
// respuesta como la primera visita sin caché, para ver las cards de carga.
async function demoListing(result) {
  const demo = await demoData();
  return demo ? demo.fixtures.catalogListing(demo.mode, result) : result;
}

export async function getDownloadsTable() {
  const table = await downloadsTable();
  const demo = await demoData();
  return demo ? demo.fixtures.downloadsTable(demo.mode, table) : table;
}

async function downloadsTable() {
  const { groups } = await loadCatalog();
  // Orden de entrada: alfabético por colección (sin colección, por su familia,
  // que es el nombre que muestra la fila) y, dentro de cada una, por potencia,
  // aunque sean de productos distintos. A igual potencia, juntas las del mismo
  // producto (en el orden de los grupos) y después temperatura y acabado
  // (decisiones.md, 2026-10-29 · Descargas: ordenar por columna).
  const collectionKey = (group) => group.collectionData?.name || group.family || group.name;
  const byName = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
  const groupIndex = new Map(groups.map((group, i) => [group, i]));
  // Un grupo con varios product_name (Daö Simple, Daö Doble…): juntas las de cada nombre,
  // en el orden en que aparecen
  const nameIndex = (group, variant) => group.variants.findIndex((v) => v.name === variant.name);
  const variants = groups
    .flatMap((group) => group.variants.map((variant) => ({ group, variant })))
    .map((item, i) => [item, i])
    .sort(([a, i], [b, j]) =>
      byName.compare(collectionKey(a.group), collectionKey(b.group)) ||
      compareValues(a.variant.values.potencia, b.variant.values.potencia) ||
      groupIndex.get(a.group) - groupIndex.get(b.group) ||
      nameIndex(a.group, a.variant) - nameIndex(b.group, b.variant) ||
      compareVariants(a.variant, b.variant) ||
      i - j)
    .map(([item]) => item);
  const varies = (field) => new Set(variants.map(({ variant }) => variant.values[field]).filter(hasValue)).size > 1;
  return {
    // Columnas: las mismas que las de la ficha (TABLE_COLUMNS)
    columns: tableColumns(variants.map(({ variant }) => variant)),
    filters: DOWNLOAD_FILTERS.filter(({ field }) => varies(field)).map(({ field, label }) => ({
      key: field,
      label,
      swatches: attributeInfo(field).control === 'swatches',
    })),
    // name, href y meta: tabla de Descargas · propuesta (2575:22875): nombre
    // del producto sobre el SKU, «Ver producto» en Mobile y el resumen de la
    // variante en el modal («Negro, 6 W, luz cálida»).
    rows: variants.map(({ group, variant }) => ({
      sku: variant.sku,
      name: group.variantNames ? variant.name : shortName(group, groups),
      href: productHref(group.id, variant.sku),
      meta: group.variantAttributes.map((field) => variant.values[field]).filter(hasValue).join(', '),
      thumb: variant.images?.studio ?? null,
      search: [group.name, variant.name, group.collectionData?.name].filter(Boolean).join(' '),
      attributes: variant.values,
      values: tableValues(variant.values),
    })),
  };
}

/** Archivos de un SKU de cualquier grupo (modal de la página Descargas). [] si no existe. */
export async function skuDownloads(sku) {
  const demo = await demoData();
  const files = demo?.fixtures.skuFiles(demo.mode, sku);
  if (files) return files;
  const { groups } = await loadCatalog();
  const group = groups.find((g) => g.variants.some((v) => v.sku === sku));
  if (!group) return [];
  await ensureDetails(group);
  return downloads(group.variants.find((v) => v.sku === sku));
}

/**
 * Datos de la ficha técnica en PDF de un SKU de cualquier grupo: { name, sku,
 * image, cota, sections }, o null si no existe. image es la imagen
 * principal (img_main en Typesense); si falta, la de estudio de la variante o
 * de la predeterminada. cota, el dibujo con medidas (cotas_img) o null.
 * sections, como el acordeón de la ficha.
 */
export async function getDatasheet(sku) {
  const { groups } = await loadCatalog();
  // La URL de la ficha técnica lleva el SKU en mayúscula (?sku=). La base puede
  // traerlo con otra caja: se compara sin distinguir mayúsculas.
  const wanted = String(sku ?? '').trim().toUpperCase();
  const group = groups.find((g) => g.variants.some((v) => String(v.sku).toUpperCase() === wanted));
  if (!group) return null;
  const variant = group.variants.find((v) => String(v.sku).toUpperCase() === wanted);
  const own = pick(variant.images);
  const base = pick(group.defaultVariant.images);
  const data = {
    name: variantName(group, variant),
    sku: variant.sku,
    image: own.main ?? own.studio ?? base.main ?? base.studio ?? null,
    cota: variant.cota ?? null,
    sections: specSections(variant.values),
  };
  // Demo: ?data=datasheet-error para ver el mensaje de error.
  const demo = await demoData();
  return demo ? demo.fixtures.datasheet(demo.mode, data) : data;
}

/**
 * Cards de grupos elegidos a mano (Productos destacados del Home), en el
 * mismo orden. Un grupo que no existe se saltea. Los datos de cada
 * card son los de las demás (specs).
 */
export async function getProductCards(groupIds) {
  const { groupById } = await loadCatalog();
  const cards = groupIds.map((id) => groupById.get(id)).filter(Boolean).map((group) => productCard(group));
  // Demo: ?data=loading… demora igual que el listado, para ver las cards de carga del Home.
  const demo = await demoData();
  if (!demo?.mode.startsWith('loading')) return cards;
  const listing = await demo.fixtures.catalogListing(demo.mode, { cards, count: cards.length, filters: [] });
  return listing.cards;
}

/**
 * Productos recomendados del buscador (search-sheet con el campo vacío): una
 * card por cada SKU marcado como novedad en la base (columna «new» de Sheets),
 * en el orden de la base. La card toma las fotos de ese SKU (no las del
 * predeterminado del grupo, así se ven las diferencias de color) y enlaza a él
 * (?sku=). Sin ninguno marcado no hay recomendados y el bloque no se muestra
 * (decisiones.md, 2026-10-15 · Recomendados del buscador).
 */
export async function getRecommendedProducts() {
  const { groups } = await loadCatalog();
  const cards = groups.flatMap((group) => group.variants.filter((variant) => variant.isNew).map((variant) => ({ ...productCard(group, variant), name: variantName(group, variant), meta: productKind(group) })));
  // El orden lo da src/data/recommended.js; sort es estable: lo que no está en la lista sigue el orden de la base
  return cards.sort((a, b) => recommendedRank(a.name) - recommendedRank(b.name));
}

// Tipo de producto: la aplicación de una luminaria («Jardín», «Colgante») o
// el tipo si no es luminaria («Lámpara»).
function productKind(group) {
  if (group.productType && group.productType !== 'Luminaria') return group.productType;
  return group.application ?? group.productType ?? '';
}

// En el orden de Descargas de la Ficha de Final (1218:10596)
const DOWNLOAD_LABELS = { cad: 'CAD 2D/3D', manual: 'Manual', ies: 'IES', fotometria: 'Fotometría', cotas: 'Cotas' };

// Dibujo con cotas de una variante (cotas_img de la base); null si no tiene.
const cotaOf = (variant) => variant.cota ?? null;

/** Archivos de un SKU: [{ type, label, href }], solo los que existen. */
function downloads(variant) {
  const files = { ...pick(variant.downloads), cotas: cotaOf(variant) };
  return Object.keys(DOWNLOAD_LABELS)
    .filter((type) => files[type])
    .map((type) => ({ type, label: DOWNLOAD_LABELS[type], href: files[type] }));
}

/**
 * Lo que cambia con la variante: descripción, galería, especificaciones por
 * sección y descargas. Una variante sin fotos propias no toma las de la
 * predeterminada (serían de otro color o tamaño): la galería queda vacía y se
 * ve el fondo neutro (decisiones.md, 2026-10-07 · Base de datos sin IDs).
 */
export function variantDetails(group, sku) {
  const variant = group.variants.find((v) => v.sku === sku) ?? group.defaultVariant;
  const own = pick(variant.images);
  const gallery = [...(own.gallery ?? [own.studio].filter(Boolean))];
  const galleryOn = [...(own.galleryOn ?? [own.studioOn ?? null])];
  // Las demás fotos de ambiente del grupo (sin versión encendida) van en el hero, después de la de ambiente 1
  const extra = (group.images?.heroExtra ?? []).filter((src) => !gallery.includes(src));
  if (extra.length) {
    const at = gallery.includes(own.context) ? gallery.indexOf(own.context) + 1 : gallery.length;
    gallery.splice(at, 0, ...extra);
    galleryOn.splice(at, 0, ...extra.map(() => null));
  }
  return {
    sku: variant.sku,
    // «Daö Doble» dentro del grupo «Daö»; un grupo con un solo product_name usa el suyo
    name: variantName(group, variant),
    description: variant.description,
    values: variant.values,
    // Lo que ya se elige como atributo de variante (ej. potencia) no se repite en la banda
    keyData: keyData(variant.values, group.variantAttributes ?? []),
    images: gallery.map((src, i) => ({ src, srcOn: galleryOn[i] ?? null, alt: `${group.name}, imagen ${i + 1}` })),
    sections: specSections(variant.values),
    downloads: downloads(variant),
    cota: cotaOf(variant),
  };
}

// ── Colección ────────────────────────────────────────────────────────
/**
 * Página de colección: { collection, cards: una por grupo, images: { gallery[],
 * description, inspiration[] } }. null si no existe. */
export async function getCollection(id) {
  const { collectionById, groups } = await loadCatalog();
  const collection = collectionById.get(id);
  if (!collection) return null;
  const images = collection.images ?? {};
  return {
    collection,
    // Una card por cada SKU marcado con is_group_default (casi siempre uno por grupo)
    cards: groups.filter((g) => g.collection === id).flatMap((g) => markedCards(g)),
    images: {
      gallery: unique(images.gallery),
      description: hasValue(images.description) ? images.description : null,
      inspiration: unique(images.inspiration),
    },
  };
}

// Datos de la card: una sola línea con ángulo · IP · CRI · UGR (el que falta no se muestra); la
// temperatura de color va aparte, dentro de la imagen. IK, potencia y el resto quedan para la ficha.
// TODO (diseño): confirmar los datos de la card y su estilo.
const numberOf = (value) => Number.parseFloat(String(value).replace(/^x/i, '').replace(',', '.')); // ignora el «x1» de los módulos

function fieldValues(group, field) {
  const values = [...new Set(group.variants.map((v) => v.values[field]).filter(hasValue))];
  return values.sort((a, b) => numberOf(a) - numberOf(b) || String(a).localeCompare(String(b), 'es'));
}

// «6W» y «12W» → «6 – 12 W»; sin unidad en común, los valores completos
function valueRange(values) {
  if (values.length < 2) return values[0] ?? '';
  const parts = [values[0], values.at(-1)].map((value) => String(value).trim().match(/^([\d.,]+)\s*(\D*)$/));
  // «24°» y «60°» → «24° – 60°» (los grados van pegados al número; la base usa ° o º)
  if (parts.every((part) => /^[°º]$/.test(part?.[2] ?? ''))) return `${values[0]} – ${values.at(-1)}`;
  if (parts.every(Boolean) && parts[0][2] && parts[0][2] === parts[1][2]) return `${parts[0][1]} – ${parts[1][1]} ${parts[0][2]}`;
  return `${values[0]} – ${values.at(-1)}`;
}

// Valor de un dato en las variantes dadas: el rango o los valores («2700K / 3000K»)
function keyValue(variants, field) {
  const info = attributeInfo(field);
  const values = fieldValues({ variants }, field).map((value) => specValue(info, value));
  if (!values.length) return '';
  // El ángulo, como la potencia, en rango («15° – 60°»): con muchas ópticas la lista no entraba en la card
  if (field === 'potencia' || field === 'angulo_apertura') return valueRange(values);
  const text = values.join(' / ');
  return field === 'cri' ? `CRI ${text}` : field === 'ugr' ? `UGR ${text}` : text;
}

// Datos de la card en una línea: [[ángulo, IP, CRI, UGR]], cada dato aparte (la card los separa con
// una línea vertical). El ángulo es el único que puede variar entre las `variants` que agrupa la card
// (rango); IP, CRI y UGR son los de la variante que muestra (`shown`), no los de todo el grupo.
// skip: campos que ya van en el nombre de la card.
const CARD_FIELDS = ['angulo_apertura', 'proteccion_ip', 'cri', 'ugr'];
const cardSpecs = (variants, shown, skip = []) => {
  const parts = CARD_FIELDS.filter((field) => !skip.includes(field))
    .map((field) => ({ text: keyValue(field === 'angulo_apertura' ? variants : [shown], field), tip: FIELD_TIPS[field] }))
    .filter((part) => part.text);
  return parts.length ? [parts] : [];
};

const specs = (group, variant) => cardSpecs(group.variants, variant);

// Temperatura de color de la variante: va dentro de la imagen de la card, abajo a la derecha
const temperatureOf = (variant) => (hasValue(variant.values.temperatura_color) ? String(variant.values.temperatura_color).trim() : '');

// Datos clave de la ficha, en este orden. «proteccion» junta IP e IK («IP65 / IK06»).
const KEY_FIELDS = ['temperatura_color', 'potencia', 'angulo_apertura', 'proteccion', 'cri'];
const KEY_LABELS = { temperatura_color: 'Temperatura', potencia: 'Potencia', angulo_apertura: 'Ángulo', proteccion: 'Protección', cri: 'CRI' };
const PROTECTION = ['proteccion_ip', 'proteccion_ik'];

/**
 * Datos clave de una variante para la banda de la ficha: { items: [{ field, label, value }] }.
 * skip: campos que ya se eligen como atributo de variante (potencia…): no se repiten en la banda.
 */
export function keyData(values, skip = []) {
  const valueOf = (field) => field === 'proteccion'
    ? PROTECTION.filter((part) => hasValue(values[part])).map((part) => specValue(attributeInfo(part), values[part])).join(' / ')
    : hasValue(values[field]) ? specValue(attributeInfo(field), values[field]) : '';
  const items = KEY_FIELDS
    .filter((field) => !skip.includes(field))
    .map((field) => ({ field, label: KEY_LABELS[field], value: valueOf(field) }))
    .filter((item) => item.value);
  return { items };
}

// ── Comparativa ──────────────────────────────────────────────────────
// Los SKU de un grupo con la forma que esperan las funciones de variants.js.
const variantList = (group) => group.variants.map((v) => ({ sku: v.sku, isDefault: v === group.defaultVariant, attributes: v.values }));

const selectionOf = (group, variant) => Object.fromEntries(group.variantAttributes.map((field) => [field, variant.values[field]]));

/**
 * Selectores de variante de una columna de la comparativa: uno por campo de
 * VARIANT_ATTRIBUTES, en el orden y con la misma disponibilidad que el
 * configurador de la ficha (característica madre primero; una opción que no
 * forma un SKU con las de arriba va deshabilitada).
 *   [{ field, label, value, options: [{ value, label, disabled, showSwatch, swatch }] }]
 * swatch: imagen del acabado (finishes.js); sin imagen, el select muestra el neutro.
 */
function compareAttributes(group, variant) {
  const selection = selectionOf(group, variant);
  return variantOptions(variantList(group), group.variantAttributes, selection).map(({ attribute, options }) => {
    const info = attributeInfo(attribute);
    return {
      field: attribute,
      label: info.label,
      value: selection[attribute] ?? '',
      // La muestra solo en los campos de acabado/color (select: swatch solo si es acabado)
      options: options.map((o) => ({
        value: o.value,
        label: o.value,
        disabled: o.disabled,
        showSwatch: info.control === 'swatches',
        swatch: info.control === 'swatches' ? finishImage(o.value, group.family) ?? undefined : undefined,
      })),
    };
  });
}

/**
 * SKU que queda al cambiar un atributo de variante en una columna de la
 * comparativa (mismo criterio que la ficha: choose + findVariant). null si
 * esa combinación no existe.
 */
export async function skuForAttribute(sku, field, value) {
  const { groups } = await loadCatalog();
  const group = groups.find((g) => g.variants.some((v) => v.sku === sku));
  const current = group?.variants.find((v) => v.sku === sku);
  if (!group || !current) return null;
  const selection = choose(variantList(group), group.variantAttributes, selectionOf(group, current), field, value);
  return findVariant(variantList(group), selection)?.sku ?? null;
}

/** Datos de compare-header + compare-table para hasta 3 SKU (los que no existen se omiten). */
export async function getCompare(skus) {
  const { groups } = await loadCatalog();
  const found = skus.slice(0, 3).flatMap((sku) => {
    const group = groups.find((g) => g.variants.some((v) => v.sku === sku));
    return group ? [{ group, variant: group.variants.find((v) => v.sku === sku) }] : [];
  });
  const products = found.map(({ group, variant }) => {
    const card = productCard(group, variant);
    return {
      sku: variant.sku,
      name: variantName(group, variant),
      meta: variant.sku,
      image: card.image,
      href: card.href,
      attributes: compareAttributes(group, variant),
    };
  });
  const sections = specSections(Object.assign({}, ...found.map(({ variant }) => variant.values)));
  const tableGroups = sections.map((section) => ({
    label: section.label,
    // help: explicación del ⓘ de la etiqueta (fieldHelp, src/data/attributes.js); sin texto, sin ⓘ
    rows: section.rows.map((row) => ({ label: row.label, help: fieldHelp(row.field), values: found.map(({ variant }) => variant.values[row.field] ?? '—') })),
  }));
  const commercial = tableGroups.find((g) => g.label === 'Información comercial');
  const skuRow = { label: 'SKU', values: found.map(({ variant }) => variant.sku) };
  if (commercial) commercial.rows.unshift(skuRow);
  else if (found.length) tableGroups.push({ label: 'Información comercial', rows: [skuRow] });
  return { products, groups: tableGroups };
}

// ── Búsqueda ─────────────────────────────────────────────────────────
// La usan search-dropdown (searchProducts) y el listado de Productos con ?q=
// (listProducts), con el mismo criterio (decisiones.md, 2026-10-05 · Búsqueda
// en Productos): cada palabra tiene que aparecer, sin importar tildes,
// mayúsculas ni plural, y con errores de tipeo salvo en el SKU (src/data/text.js).
// Los que coinciden tal cual van antes que los con errores de tipeo.

// categoria (campo de cada SKU: «Bolardo»…) entra en el texto del grupo, como el nombre y la aplicación (subfamilia).
const categories = (group) => [...new Set(group.variants.map((v) => v.category).filter(Boolean))];
const groupText = (group) => [group.name, group.collectionData?.name, ...group.categories.map((c) => c.application), group.productType, ...group.environment, ...categories(group)].join(' ');

/**
 * ¿El grupo coincide con la búsqueda? { variant, bySku, typo } o null. Si
 * coincide un SKU, esa variante (bySku); si no, la predeterminada. typo: la
 * coincidencia es con errores de tipeo.
 */
function searchMatch(group, words) {
  // Si el texto del grupo coincide tal cual (nombre, colección…), manda la
  // variante predeterminada (is_group_default), la misma del listado. Después,
  // un SKU tal cual (los SKU no aceptan errores de tipeo: un código parecido
  // es otro producto). Por último, el texto del grupo con errores de tipeo.
  const text = matchWords(groupText(group), words);
  if (text === 'exact') return { variant: group.defaultVariant, bySku: false, typo: false };
  const variant = group.variants.find((v) => matchWords(v.sku, words, { typos: false }));
  if (variant) return { variant, bySku: true, typo: false };
  // Un grupo que reúne varios product_name («Daö Simple», «Daö Doble»): «dao doble» lleva a esa variante.
  const named = group.variantNames ? group.variants.find((v) => matchWords(v.name, words, { typos: false })) : null;
  if (named) return { variant: named, bySku: true, typo: false };
  return text ? { variant: group.defaultVariant, bySku: false, typo: true } : null;
}

// Primero los que coinciden tal cual (orden estable dentro de cada grupo)
const exactFirst = (items) => items.sort((a, b) => Number(a.typo) - Number(b.typo));

/**
 * Búsqueda por nombre, familia, aplicación o SKU: { results: [{ kind:
 * 'product' | 'collection', name, meta, href, image }], total }. Un resultado por grupo (meta: el SKU; si coincide
 * un SKU, ese) y uno por familia (meta: "Colección"), como search-dropdown. limit: productos;
 * collectionLimit: familias, aparte, para que muchos productos no las dejen afuera. Las familias
 * llevan al listado de sus productos (?family=).
 */
export async function searchProducts(query, { limit = 5, collectionLimit = 3 } = {}) {
  const words = queryWords(query);
  if (!words.length) return { results: [], total: 0 };
  const { groups } = await loadCatalog();
  const products = exactFirst(
    groups.flatMap((group) => {
      // Un grupo sin SKU predeterminado marcado (is_group_default) no se publica: tampoco se busca
      if (!group.hasDefault) return [];
      const match = searchMatch(group, words);
      if (!match) return [];
      const card = productCard(group, match.variant);
      return [{ kind: 'product', name: match.bySku ? variantName(group, match.variant) : group.name, meta: match.variant.sku, href: card.href, image: card.image, typo: match.typo }];
    }),
  );
  const found = exactFirst(
    listedFamilies(groups).flatMap((family) => {
      const match = matchWords(family.name, words);
      const images = pick(family.groups[0].defaultVariant.images);
      return match ? [{ kind: 'collection', name: family.name, meta: 'Colección', href: categoryHref({ family: family.name }), image: images.studio ?? images.context ?? null, typo: match === 'typo' }] : [];
    }),
  );
  // Cada tipo con su propio límite: con muchos productos que coinciden («dao»: 6) las
  // colecciones no quedan afuera. El sheet las muestra en su propio grupo.
  // Las colecciones con errores de tipeo solo si ninguna coincide tal cual («dao» → Daö, no Döuli)
  const exactCollections = found.filter((c) => !c.typo);
  const collectionsShown = (exactCollections.length ? exactCollections : found).slice(0, collectionLimit);
  const results = [...products.slice(0, limit), ...collectionsShown].map(({ typo, ...result }) => result);
  // total: solo productos (luminarias). «Ver todos los resultados (N)» lleva al
  // listado de Productos, que no incluye colecciones.
  return { results, total: products.length };
}

/** URL con todos los resultados: el listado de Productos con ?q= (docs/urls.md). */
export const searchHref = (query) => `/arq/productos?q=${encodeURIComponent(query)}`;

// ── Agregar producto a la comparativa (compare-picker) ───────────────
// La meta de las filas sigue el set (Figma 2724:8761): «Exterior · Jardín» o,
// si no es luminaria, «Lámparas y artefactos · Colgante».
const PICKER_LAMPS = 'Lámparas y artefactos';
const isLuminaire = (group) => !group.productType || group.productType === 'Luminaria';

function pickerMeta(group) {
  if (isLuminaire(group)) return meta(group);
  return [PICKER_LAMPS, group.application ?? group.productType].filter(Boolean).join(' · ');
}

/**
 * Productos del modal «Agregar producto» de la comparativa: uno por grupo
 * (los que se listan), con su SKU predeterminado; si la búsqueda coincide por
 * SKU, ese SKU. query: nombre, SKU o familia, con el criterio de la búsqueda.
 * selected: SKU que ya están en la comparativa; el grupo de cualquiera de
 * ellos sale con added (State=Added).
 * Devuelve { items: [{ id, sku, name, meta, cardMeta, image, added }] }.
 */
export async function listCompareCandidates({ query = '', selected = [] } = {}) {
  const { groups } = await loadCatalog();
  const words = queryWords(query);
  const chosen = new Set(selected);
  const items = groups.flatMap((group) => {
    if (!group.hasDefault) return [];
    const found = words.length ? searchMatch(group, words) : { variant: group.defaultVariant };
    if (!found) return [];
    // El SKU del grupo que ya está en la comparativa (puede ser otro acabado):
    // es el que se quita con «Quitar» en compare-picker.
    const selectedSku = group.variants.find((v) => chosen.has(v.sku))?.sku ?? null;
    return [
      {
        id: group.id,
        sku: found.variant.sku,
        name: group.name,
        meta: pickerMeta(group),
        cardMeta: meta(group), // la de la product-card: la que guarda la compare-bar
        image: productCard(group, found.variant).image,
        added: Boolean(selectedSku),
        selectedSku,
      },
    ];
  });
  return { items };
}

// ── Navegación ───────────────────────────────────────────────────────
/**
 * Árbol único para mega-menu, menú mobile y catalog-nav (decisiones.md,
 * 2026-10-02 · Navegación), con las secciones del mega-menu de Figma (841:2282):
 *   { sections: { exterior, interior, 'lamparas-y-artefactos' }, collections }
 *   sección: { id, label, href, all: { label, href }, links: [{ label, href, count, image, thumb }] }
 *   colección: { label, meta, href, eyebrow, image, thumb }
 * Exterior, Interior y Lámparas y Artefactos: la macrofamilia, y adentro sus
 * subfamilias. En Interior y Exterior se suman Artefactos y Lámparas de ese
 * entorno (product_type). Colecciones: una por `familia` de las luminarias
 * que se listan. Las opciones sin
 * productos no aparecen; una sección sin links es null.
 * image: foto del preview del mega-menu (contexto; sin contexto, estudio).
 * fallbacks: fotos que el preview prueba en orden si image no carga.
 * thumb: miniatura del submenú mobile (estudio). eyebrow: texto sobre la foto
 * del preview en Colecciones ("Línea Interior", frame 2295:23730).
 * Foto de Por espacio (Embutir, Jardín, Artefactos…): img_ambient_1_on del
 * producto de la categoría marcado con is_menu_default. Colecciones: fotos de
 * contexto de los productos de esa familia, en orden de la hoja. Sin esa foto,
 * productos de la categoría, en orden,
 * y después las de estudio; en una colección, lo mismo (contexto de sus
 * productos y, si no hay, estudio; decisiones.md, 2026-10-28 · Mega-menu).
 */
export async function getNavigation() {
  const { groups: all } = await loadCatalog();
  const groups = all.filter((g) => g.hasDefault); // los que se listan (isListed)
  const count = (filter) => groups.filter((g) => inCategory(g, filter) && isListed(g, filter)).length;
  const groupImages = (g) => {
    const images = pick(g.defaultVariant.images);
    return { image: images.context ?? images.studio ?? null, thumb: images.studio ?? null };
  };
  // Fotos que puede probar el preview, en orden: primero las de contexto de
  // todos los productos y después las de estudio.
  const productPhotos = (list, { studio = true } = {}) => {
    const images = list.map((g) => pick(g.defaultVariant.images));
    // Contexto: el ambiente 1 encendido (el de Por espacio) y, si falta, el apagado
    return [...images.map((i) => i.contextOn ?? i.context), ...(studio ? images.map((i) => i.studio) : [])];
  };
  // image: la primera; fallbacks: las que prueba si esa no carga.
  const preview = (candidates) => {
    const [image = null, ...fallbacks] = [...new Set(candidates.filter(Boolean))];
    return { image, fallbacks };
  };
  const menuPhoto = (inside, { environment, application }) => {
    const marked = inside.filter((g) => g.menuImage);
    const main = (g) => (!environment || g.categories[0]?.environment === environment) && (!application || g.categories[0]?.application === application);
    return (marked.find(main) ?? marked[0])?.menuImage;
  };
  const link = (label, filter) => {
    const inside = groups.filter((g) => inCategory(g, filter));
    return {
      label,
      href: categoryHref(filter),
      count: count(filter),
      // Primero la del producto marcado con is_menu_default. Si son varios, la de uno que
      // tiene esta categoría como principal (la foto de Daö es la de Embutir, no la de Artefacto).
      ...preview([menuPhoto(inside, filter), ...productPhotos(inside)]),
      thumb: inside.map(groupImages).find((i) => i.image)?.thumb ?? null,
    };
  };
  const environmentSection = (environment, allLabel) => {
    const lamps = environment === LAMPS_ENVIRONMENT;
    const applications = applicationsOf(groups.filter((g) => (lamps ? isListed(g, { environment }) : g.productType === 'Luminaria')), environment);
    const links = [
      ...applications.map((application) => link(application, lamps ? { environment, application } : { environment, application, productType: 'Luminaria' })),
      ...(lamps ? [] : [link('Artefactos', { environment, productType: 'Artefacto' }), link('Lámparas', { environment, productType: 'Lámpara' })]),
    ].filter((l) => l.count);
    return links.length ? { id: normalize(environment), label: environment, href: categoryHref({ environment }), all: { label: allLabel, href: categoryHref({ environment }) }, links } : null;
  };
  const familyLink = (family) => {
    const own = family.groups;
    // Lámparas y Artefactos no es una línea: Daö es «Línea Interior»
    const environments = [...new Set(own.flatMap((g) => g.environment))].filter((env) => env !== LAMPS_ENVIRONMENT);
    return {
      label: family.name,
      meta: [...new Set(own.map((g) => g.application).filter(Boolean))].join(' · '),
      href: categoryHref({ family: family.name }),
      eyebrow: environments.length ? `Línea ${environments.join(' · ')}` : '',
      // Contexto primero; si ningún producto de la familia tiene, estudio (igual que Por espacio)
      ...preview(productPhotos(own)),
      thumb: own.map(groupImages).find((i) => i.thumb)?.thumb ?? null,
    };
  };
  return {
    sections: {
      interior: environmentSection('Interior', 'Ver todo interior'),
      exterior: environmentSection('Exterior', 'Ver todo exterior'),
      'lamparas-y-artefactos': environmentSection(LAMPS_ENVIRONMENT, 'Ver todo lámparas y artefactos'),
    },
    collections: listedFamilies(groups).map(familyLink),
  };
}

// Links de catalog-nav (sidebar de Productos). Los grupos (Interior, Exterior,
// Lámparas y artefactos, Colecciones) y su "Todo…" están fijos en el HTML de
// la página; esto trae lo de adentro. Solo las categorías con productos.
export async function getCatalogNav() {
  const { groups: all } = await loadCatalog();
  const groups = all.filter((g) => g.hasDefault);
  const count = (filter) => groups.filter((g) => inCategory(g, filter) && isListed(g, filter)).length;
  const link = (label, filter) => ({ label, href: categoryHref(filter), count: count(filter) });
  const environment = (env) => {
    const lamps = env === LAMPS_ENVIRONMENT;
    const applications = applicationsOf(groups.filter((g) => (lamps ? isListed(g, { environment: env }) : g.productType === 'Luminaria')), env);
    return [
      ...applications.map((application) => link(application, lamps ? { environment: env, application } : { environment: env, application, productType: 'Luminaria' })),
      ...(lamps ? [] : [link('Artefactos', { environment: env, productType: 'Artefacto' }), link('Lámparas', { environment: env, productType: 'Lámpara' })]),
    ].filter((l) => l.count);
  };
  return {
    interior: environment('Interior'),
    exterior: environment('Exterior'),
    'lamparas-artefactos': environment(LAMPS_ENVIRONMENT),
    colecciones: listedFamilies(groups).map((family) => ({ label: family.name, href: categoryHref({ family: family.name }) })),
  };
}

export { ATTRIBUTES };
