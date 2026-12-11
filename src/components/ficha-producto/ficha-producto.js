// ficha-producto · contenedor de página (Final: Ficha v2 2085:26124 Desktop;
// Mobile: la v1 1220:11334 con los componentes nuevos; Iluminar 1218:11777 · 1220:12601)
//
// Ficha de un producto (grupo): hero con galería y configurador (con el
// encabezado adentro), especificaciones en un acordeón, galería de ambiente, descripción, glosario, inspiración y
// "Explora la colección". El template del CMS imprime el grupo y los textos
// y el nombre; el componente pide el resto a src/data/catalog.js, textos
// incluidos (AGENTS.md · Datos; decisiones.md, 2026-10-02 · Ficha de producto
// por grupo y 2026-10-07 · Base de datos sin IDs).
//
//   <arq-ficha-producto data-group="kanu-jardin">
//     <h1 slot="title">Kanu Jardín</h1>
//     <h2 slot="glossary-title">Glosario</h2>
//     <h2 slot="collection-title">Explora la colección</h2>
//     <h2 slot="modal-title">Descargas</h2>
//   </arq-ficha-producto>
//
// - Textos solo de los datos: descripción corta (description de la variante),
//   STORY (product_story_text) e inspiración (product_inspiration_text). Se
//   escriben en el DOM de la página, en sus slots. Si un dato falta, esa parte
//   no se muestra, aunque el HTML traiga texto: así se ve qué falta en la base.
//   Opcional: <img slot="image"> con la imagen principal (LCP); sin ella, la
//   galería la crea.
// - Variante: el slug del CMS si es un SKU (`hoshi-e-12w-15g-b-ww`); si el slug
//   es el id del grupo, sigue valiendo ?sku=. Al elegir otra, en una ficha por
//   SKU el path pasa a ese SKU. Cambian galería, sku, descripción, acordeón y descargas.
// - Iluminar: data-arq-theme="dark" en el hero (contenedor interno) y en el
//   <arq-navbar> de la página; la galería pasa a las fotos encendidas. No se
//   recuerda: recargar la ficha la deja apagada. Solo llega encendida si se
//   entró desde un listado iluminado (theme.js, takeThemeHandoff).
// - Breadcrumb y toggle Iluminar flotan sobre la foto (arriba a la izquierda y
//   abajo a la derecha). Se mide el brillo de la parte de la foto que queda
//   debajo de cada uno y se usa la versión con más contraste, con Iluminar
//   prendido o apagado. Foto clara: data-arq-theme="light" (el toggle negro de
//   siempre). Foto oscura: toggle Theme=Inverse (blanco apagado) y breadcrumb
//   en Dark. Lo mismo con las flechas y las miniaturas de la galería
//   (setOverlayTone). Se mide sobre el recuadro de la galería, así con las
//   flechas cambian apenas arranca el deslizamiento. Se vuelve a medir al
//   cambiar la foto o el tamaño. La foto se lee
//   de una copia chica con CORS (config.images.sampleBase); si no se puede, el
//   toggle sigue el modo del hero.
// - STORY (Markdown limitado): el componente arma con el texto, en el DOM de
//   la página, un <h2> con la primera línea (el título, con o sin «## », slot
//   story-title), un <p> por línea y un <ul> con las líneas «-», con createElement
//   y textContent (nunca innerHTML). Así el encabezado queda en el HTML de la página.
//   Se muestran sobre la foto de ambiente 6 a todo el ancho, que queda fija al
//   hacer scroll (parallax).
// - "Ver descargas" abre el modal de descargas de la variante elegida (el mismo que el ícono de cada fila del glosario).
// - Comparar: suma la variante elegida a la compare-bar de la ficha (hasta 3).
//   El lugar vacío (+) de la barra abre compare-picker, como en el listado.
// - "Generar ficha técnica" y "Ficha técnica" (modal del glosario) emiten arq:datasheet { sku }.
//   TODO (diseño): el PDF no tiene diseño; se genera cuando exista.

import { ArqElement } from '../../base/arq-element.js';
import { HorizontalRail } from '../../base/horizontal-rail.js';
import { SingleSelect } from '../../base/single-select.js';
import { PhotoViewer,photoViewerTemplate } from '../../base/photo-viewer.js';
import viewerCss from '../../base/photo-viewer.css?inline';
import { normalize } from '../../data/text.js';
import { animateThemeChange, refreshTheme, setBrowserBar, takeThemeHandoff, withoutThemeTransition } from '../../base/theme.js';
import { getDaoConfigurator, compatibleProducts } from '../../data/dao-config.js';
import { getProduct, getProductBySku, skuSlug, variantDetails, categoryHref, listCompareCandidates, LAMPS_ENVIRONMENT } from '../../data/catalog.js';
import { attributeInfo, fieldHelp } from '../../data/attributes.js';
import { bindInfoTips, infoTip } from '../../base/info-tip.js';
import infoTipCss from '../../base/info-tip.css?inline';
import { config } from '../../config.js';
import { GALLERY_WIDTH, sizedImage } from '../../base/image-size.js';
import { reveal, revealCss } from '../../base/reveal.js';
import { variantOptions, initialSelection, findVariant, choose, configuratorAttributes } from '../../data/variants.js';
import '../breadcrumb/breadcrumb.js';
import '../breadcrumb-item/breadcrumb-item.js';
import '../button/button.js';
import '../toggle/toggle.js';
import '../checkbox/checkbox.js';
import { focusHeading } from '../compare-bar/compare-bar.js';
import '../compare-picker/compare-picker.js';
import '../product-gallery/product-gallery.js';
import '../sku/sku.js';
import { temperatureColor } from '../../base/color-temperature.js';
import '../option-group/option-group.js';
import '../option-tile/option-tile.js';
import '../swatch-picker/swatch-picker.js';
import '../swatch/swatch.js';
import '../tab/tab.js';
import '../dao-configurator/dao-configurator.js';
import '../compatible-products/compatible-products.js';
import '../accordion-item/accordion-item.js';
import '../spec-list/spec-list.js';
import '../spec-row/spec-row.js';
import '../variants-table/variants-table.js';
import { appendFinishes, appendSpecs } from '../product-card/product-card.js';
import '../carousel-controls/carousel-controls.js';
import '../icon-button/icon-button.js';
import '../download-modal/download-modal.js';
import '../download-item/download-item.js';
import '../form-message/form-message.js';
import css from './ficha-producto.css?inline';
import { tokenMs } from '../../base/motion.js';


// Secciones apagadas por ahora (2026-10-27). El código y los estilos siguen para
// volver a prenderlas poniendo la constante en true.
// - Galería de ambiente que se desplaza: no hay tantas fotos; queda la de
//   ambiente encendido en la galería del hero.
// - Descripción (STORY) con foto fija (parallax).
// - Inspiración (2026-10-28): el texto de inspiración con su video y su foto vertical.
const SHOW_AMBIENT_GALLERY = false;
const SHOW_STORY_PARALLAX = false;
const SHOW_INSPIRATION = false;

const sameSku = (sku, slug) => {
  let wanted = String(slug ?? '').trim();
  try { wanted = decodeURIComponent(wanted); } catch { /* ya venía decodificado */ }
  return String(sku).trim().toLowerCase() === wanted.toLowerCase();
};

const TEXT = {
  loading: 'Cargando producto…',
  notFound: 'No encontramos este producto.',
  error: 'No se pudo cargar el producto. Probá de nuevo en unos minutos.',
  datasheet: 'Ficha técnica',
  commercial: 'Características comerciales',
  configure: 'Configurar Daö',
  generating: 'Generando…',
  datasheetError: 'No se pudo generar la ficha técnica. Probá de nuevo.',
  previous: 'Anterior',
  next: 'Siguiente',
};


// Brillo (luminancia relativa, WCAG) de la foto debajo del toggle o del
// breadcrumb a partir del cual la versión oscura (neutral/900) contrasta más
// que la clara (neutral/200): (L + 0,05)² = (0,0052 + 0,05) × (0,745 + 0,05) → L ≈ 0,16.
const BACKDROP_LIGHT = 0.16;
const BACKDROP_SAMPLE = 16;
// La cota se amplía al tocarla solo en Mobile
const COTA_EXPANDS = matchMedia('(max-width: 767px)');
// Hero desde 1024 px: hasta qué alto de pantalla (más el de compare-bar
// plegada, si se ve) el configurador se achica para entrar con los botones a
// la vista (data-size en .hero, ficha-producto.css). Medido con Daö, tres
// selectores (decisiones.md, 2026-11-02 · Ficha: hero en la pantalla).
const HERO_SIZES = [['tight', 649], ['compact', 799]];
// Botón (rol, foco y nombre) solo mientras se puede ampliar
const cotaExpandable = (img) => {
  const on = COTA_EXPANDS.matches;
  img.classList.toggle('is-expandable', on);
  if (on) {
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.setAttribute('aria-label', `Ampliar ${img.alt}`);
  } else {
    img.removeAttribute('tabindex');
    img.removeAttribute('role');
    img.removeAttribute('aria-label');
  }
}; // lado de la muestra reducida, en píxeles de canvas

// Productos con las fotos de estudio recortadas en zoom por diseño (no llevan
// aire en la galería): los de Exterior, salvo los de ZOOM_EXCEPTIONS, que sí
// se ven enteros (contain, sin object-fit: cover), y los de ZOOM_ALWAYS (Afo,
// Mizu y Kiri): llenan el recuadro, también la foto encendida.
// TODO (datos): marcarlo en la base.
const ZOOM_EXCEPTIONS = ['tori visera', 'mini tori'];
// Mini Tori se ve entero, como la excepción, pero sin el margen del aire y apoyado abajo.
const CONTAIN_GROUPS = ['mini tori'];
const ZOOM_ALWAYS = ['afo', 'mizu', 'kiri'];
const plain = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const hasZoomPhotos = (group) => ZOOM_ALWAYS.includes(plain(group.name)) || (group.environment?.includes('Exterior') && !ZOOM_EXCEPTIONS.includes(plain(group.name)));

// Copia chica de la foto que se puede leer con CORS (config.images); null si
// la foto viene de otro servidor (no se intenta: dejaría un error en consola).
const sampleSrc = (src) => {
  const { sampleFrom, sampleBase } = config.images;
  if (src.startsWith(sampleFrom)) return sampleBase + src.slice(sampleFrom.length);
  const cdn = new URL(sampleBase).origin;
  return src.startsWith(`${cdn}/`) ? src : null;
};

const toLinear = (channel) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

// Familia (sin tildes ni mayúsculas) de los productos de la ficha sin Iluminar
const NO_ILLUMINATION_FAMILY = 'dao';
// Grupos sueltos sin Iluminar: Tori Visera (por id de grupo) y el frente de PAR11 (por su grupo_variantes)
const NO_ILLUMINATION_GROUP_ID = 'tori-visera';
const NO_ILLUMINATION_VARIANT_GROUP = /^PAR11-.*FRENTE/i;

class ArqFichaProducto extends ArqElement {
  static tag = 'arq-ficha-producto';
  static styles = revealCss + css + viewerCss + infoTipCss;
  static template =
    `<div class="page">` +
    // Hero (Ficha v2, 2085:27570): galería a sangre a la izquierda y configurador
    // a la derecha, con el encabezado adentro. Iluminar pone data-arq-theme="dark"
    // en este contenedor.
    `<div class="hero">` +
    `<div class="configurator">` +
    `<div class="gallery-column">` +
    `<arq-product-gallery class="gallery" fill inset-thumbs>` +
    `<arq-breadcrumb class="breadcrumb needs-data" slot="overlay"></arq-breadcrumb>` +
    `<arq-toggle class="iluminar needs-data" slot="overlay" show-label>Iluminar</arq-toggle>` +
    `</arq-product-gallery>` +
    `</div>` +
    `<div class="configurator-column">` +
    `<div class="header">` +
    `<div class="title-row">` +
    `<div class="title role-display"><slot name="title"></slot></div>` +
    `</div>` +
    // debajo del nombre, descripción y SKU (14 px); después los atributos por los que
    // cambia (se eligen acá), el resumen de características
    `<div class="fineprint">` +
    // Descripción de la variante: en 14 px y discreta
    // (decisiones.md, 2026-10-21 · Configurador de la ficha)
    `<arq-sku class="sku needs-data" size="compact" data-arq-copy-motion></arq-sku>` +
    `<div class="description role-body"><span class="variant-description" hidden></span></div>` +
    `</div>` +
    `<div class="options needs-data"></div>` +
    `<div class="keyinfo"><dl class="keydata" hidden></dl></div>` +
    `</div>` +
    `<div class="info">` +
    `<p class="status role-body" role="status"></p>` +
    `</div>` +
    `<div class="buy needs-data">` +
    `<arq-checkbox class="compare" show-label>Comparar</arq-checkbox>` +
    `<div class="actions">` +
    `<arq-button class="datasheet">Generar ficha técnica</arq-button>` +
    `<arq-button class="to-downloads" type="outline">Ver descargas</arq-button>` +
    `</div>` +
    `<arq-form-message class="datasheet-error" tone="error"></arq-form-message>` +
    `</div>` +
    `</div>` +
    `</div>` +
    `</div>` +
    // Especificaciones (cambian con la variante)
    `<div class="details needs-data">` +
    `<div class="spec-tabs" role="tablist" aria-label="Información técnica" hidden></div>` +
    `<div class="spec-panels"></div>` +
    `</div>` +
    // Productos compatibles (colección Daö)
    `<arq-compatible-products class="compatible needs-data">` +
    `<span slot="title" class="compatible-title"><slot name="compatible-title"></slot></span>` +
    `<span slot="title" class="accessory-title" hidden><slot name="accessory-title"></slot></span>` +
    `<span slot="title" class="accessory-compatible-title" hidden><slot name="accessory-compatible-title"></slot></span>` +
    `<span slot="title" class="product-compatible-title" hidden><slot name="product-compatible-title"></slot></span>` +
    `<arq-button class="config-cta config-cta-inline" slot="action" hidden>${TEXT.configure}</arq-button>` +
    `</arq-compatible-products>` +
    // Galería de ambiente
    `<div class="ambient-block needs-data" hidden>` +
    `<div class="ambient" role="region" aria-label="Galería de ambiente" tabindex="0"></div>` +
    // Flechas debajo de las fotos en pantallas sin cursor (táctiles); con cursor, la flecha sigue al mouse
    `<div class="ambient-controls">` +
    `<arq-icon-button class="ambient-prev" icon="chevron-left" size="large" background="outline" disabled>${TEXT.previous}</arq-icon-button>` +
    `<arq-icon-button class="ambient-next" icon="chevron-right" size="large" background="outline">${TEXT.next}</arq-icon-button>` +
    `</div>` +
    `</div>` +
    photoViewerTemplate +
    // Glosario de variantes
    `<div class="glossary needs-data">` +
    `<div class="glossary-title role-display-sm"><slot name="glossary-title"></slot></div>` +
    `<arq-variants-table class="table" downloads="downloads-modal"></arq-variants-table>` +
    `</div>` +
    // Descripción (STORY): foto a todo el ancho con el texto encima (Dark local)
    `<div class="story-block needs-data"${SHOW_STORY_PARALLAX ? '' : ' hidden'}>` +
    `<div class="story" data-arq-theme="dark" hidden>` +
    `<div class="story-bg" hidden><img alt="" loading="lazy"></div>` +
    `<div class="story-title"><slot name="story-title"></slot></div>` +
    `<div class="story-body">` +
    `<div class="story-text"><slot name="story-text"></slot><slot name="story-list"></slot></div>` +
    `<arq-button class="story-link" type="underline" show-underline show-icon icon="arrow-up-right" hidden></arq-button>` +
    `</div>` +
    `</div>` +
    `</div>` +
    // Inspiración: foto ancha o video + foto vertical, y el texto a la derecha
    `<div class="inspiration" hidden>` +
    `<div class="inspiration-copy">` +
    `<div class="inspiration-text role-body-lg"><slot name="inspiration"></slot></div>` +
    `</div>` +
    `<div class="inspiration-images needs-data"></div>` +
    `</div>` +
    // Explora la colección (Light, sobre color/surface/subtle: Figma V1 y V2)
    `<div class="collection needs-data" hidden>` +
    `<div class="collection-intro">` +
    `<div class="collection-title role-heading-1"><slot name="collection-title"></slot></div>` +
    `<arq-button class="collection-link" type="underline" show-underline show-icon icon="arrow-up-right"></arq-button>` +
    `</div>` +
    `<div class="collection-rail">` +
    `<arq-carousel-controls class="collection-controls" buttons="carousel" progress="scroll" for="collection-rail" step="item" label-prev="Productos anteriores" label-next="Productos siguientes"></arq-carousel-controls>` +
    `<div class="cards" id="collection-rail"></div>` +
    `</div>` +
    `</div>` +
    `</div>` +
    `<arq-dao-configurator class="dao-config"></arq-dao-configurator>` +
    `<arq-compare-bar class="compare-bar"></arq-compare-bar>` +
    `<arq-compare-picker class="picker"></arq-compare-picker>` +
    `<arq-download-modal id="downloads-modal" show-product><slot name="modal-title" slot="title"></slot>` +
    `<arq-form-message class="datasheet-error" slot="message" tone="error"></arq-form-message></arq-download-modal>`;

  #product = null;
  #ambientRail = null;
  #collectionRail = null;
  #collectionResize = null;
  #collectionReveal = null;
  #viewer = null;
  #syncCotas = () => this.shadowRoot.querySelectorAll('.cota').forEach(cotaExpandable);

  connectedCallback() {
    super.connectedCallback();
    COTA_EXPANDS.addEventListener('change', this.#syncCotas);
    addEventListener('resize', this.#syncHeroSize);
    this.#ambientRail?.connect();
    this.#collectionRail?.connect();
  }

  disconnectedCallback() {
    COTA_EXPANDS.removeEventListener('change', this.#syncCotas);
    removeEventListener('resize', this.#syncHeroSize);
    this.#ambientRail?.disconnect();
    this.#collectionRail?.disconnect();
    this.#viewer?.close();
  }

  #compareSpace = 0;

  #setCompareSpace(height) {
    this.#compareSpace = height;
    this.shadowRoot.querySelector('.hero').style.setProperty('--compare-space', `${height}px`);
    this.#syncHeroSize();
  }

  // Tamaño del configurador según el alto libre (HERO_SIZES)
  #syncHeroSize = () => {
    const hero = this.shadowRoot?.querySelector('.hero');
    if (!hero) return;
    const extra = this.#compareSpace;
    const size = HERO_SIZES.find(([, height]) => matchMedia(`(min-width: 1024px) and (max-height: ${height + extra}px)`).matches)?.[0];
    if (size) hero.dataset.size = size;
    else delete hero.dataset.size;
  };

  #selection = {};
  // Atributos del configurador: variant_attributes y el color si es uno solo (configuratorAttributes)
  #attributes = [];
  #storyHasText = false;
  #sku = null;
  // El slug del CMS es un SKU, no el id del grupo. La URL es /arq/producto/{sku}.
  #bySku = false;

  setup() {
    // ⓘ de las especificaciones y los datos clave (como las fichas de macroled.com.ar)
    bindInfoTips(this.shadowRoot);
    const root = this.shadowRoot;
    const specTabs = root.querySelector('.spec-tabs');
    new SingleSelect(specTabs, { items: 'arq-tab' });
    specTabs.addEventListener('arq:change', (event) => {
      event.stopPropagation();
      this.#showSpecTab(event.detail.value);
    });
    this.#moveMainImage();
    root.querySelector('slot[name="inspiration"]').addEventListener('slotchange', () => this.#syncInspiration());
    this.#syncInspiration();

    this.#setupAmbient();
    // Explora la colección: se arrastra con el mouse (cursor grab) además de las flechas
    this.#collectionRail = new HorizontalRail(this, root.querySelector('.cards'));
    this.#collectionRail.connect();
    // Las flechas de Explora la colección solo van si hay algo para desplazar (con las cards a la vista,
    // sin scroll, se sacan en lugar de dejarlas deshabilitadas)
    this.#collectionResize = new ResizeObserver(() => this.#syncCollectionControls());
    this.#collectionResize.observe(root.querySelector('.cards'));

    // Hasta 1023 px (Tablet y Mobile) Iluminar es solo el interruptor; la palabra queda
    // oculta para lectores de pantalla (show-label apagado)
    const compact = matchMedia('(max-width: 1023px)');
    const syncLabel = () => (root.querySelector('.iluminar').showLabel = !compact.matches);
    compact.addEventListener('change', syncLabel);
    syncLabel();

    root.querySelector('.iluminar').addEventListener('arq:change', (event) => this.#iluminar(event.detail.checked));
    // Clic o toque en la foto del hero: la galería ampliada, en el mismo visor
    // que la galería de ambiente y la cota (2026-11-02)
    root.querySelector('.gallery').addEventListener('arq:open', (event) => {
      const { index, photos, opener } = event.detail;
      this.#photoViewer().open(index, opener, photos);
    });
    // compare-bar plegada ocupa el pie de la pantalla: el hero la descuenta.
    // Si la página carga con productos elegidos, la barra ya avisó antes de
    // este listener: se lee su alto también ahora.
    const compareBar = root.querySelector('.compare-bar');
    compareBar.addEventListener('arq:compare-space', (event) => this.#setCompareSpace(event.detail.height));
    this.#setCompareSpace(compareBar.foldedHeight ?? 0);
    this.#watchToggleBackdrop();
    // Viene de Productos o Colecciones iluminado: la ficha arranca iluminada, sin fundido
    if (takeThemeHandoff()) {
      root.querySelector('.iluminar').checked = true;
      withoutThemeTransition(() => this.#applyDark(true));
    }
    root.querySelector('.options').addEventListener('arq:change', (event) => {
      const attribute = event.target.closest('[data-attribute]')?.dataset.attribute;
      if (!attribute || !event.detail?.selected) return;
      this.#selection = choose(this.#product.variants, this.#attributes, this.#selection, attribute, event.detail.value);
      this.#refreshOptions();
      this.#showVariant({ updateUrl: true });
    });
    root.querySelector('.datasheet').addEventListener('click', (event) => this.#datasheet(this.#sku, event.currentTarget));
    // Mismo modal que el ícono de cada fila del glosario, con la variante elegida
    root.querySelector('.to-downloads').addEventListener('click', (event) => {
      this.#fillModal(this.#sku);
      root.querySelector('arq-download-modal').show(event.currentTarget);
    });
    for (const cta of root.querySelectorAll('.config-cta')) {
      cta.addEventListener('click', () => root.querySelector('.dao-config').show(this.#sku, cta));
    }
    // Comparar: suma o saca la variante elegida de la compare-bar (hasta 3)
    const compare = root.querySelector('.compare');
    const bar = root.querySelector('.compare-bar');
    compare.addEventListener('arq:change', (event) => {
      event.stopPropagation();
      if (!this.#sku) return;
      if (!event.detail.checked) bar.remove(this.#sku);
      else if (!bar.add(this.#compareItem())) compare.checked = false; // ya hay 3
    });
    bar.addEventListener('arq:compare-change', () => {
      compare.checked = bar.has(this.#sku);
      if (picker.open) this.#loadPicker();
    });
    // «Agregar producto» (compare-picker): lo abre el lugar vacío (+) de la
    // compare-bar; lo que se agrega va a la barra (como en catalog-listing).
    const picker = root.querySelector('.picker');
    bar.addEventListener('arq:add', (event) => {
      event.stopPropagation();
      picker.show(); // emite arq:search: carga la lista
    });
    // Un lugar con producto: «Cambiar producto»
    bar.addEventListener('arq:replace', (event) => {
      event.stopPropagation();
      picker.show(null, { replace: event.detail.sku });
    });
    // La barra vacía se cerró: el foco va al título de la ficha
    bar.addEventListener('arq:dismiss', () => focusHeading(this));
    picker.addEventListener('arq:search', () => this.#loadPicker());
    // El lugar que lo abrió cambió: el foco va al producto elegido
    picker.addEventListener('arq:close', (event) => {
      if (event.detail.restored) return;
      if (event.detail.item) bar.focusItem(event.detail.item.sku);
      else bar.focusAdd();
    });
    picker.addEventListener('arq:add', (event) => {
      // En la barra, la misma meta que las cards (no la del modal)
      const { sku, name, cardMeta, meta, image } = event.detail.item;
      const item = { sku, name, meta: cardMeta ?? meta, image };
      if (event.detail.replace) bar.replace(event.detail.replace, item);
      else bar.add(item);
    });
    picker.addEventListener('arq:remove', (event) => bar.remove(event.detail.sku));

    // Glosario: el ícono de cada fila abre el modal con los archivos de ese SKU
    const table = root.querySelector('.table');
    // y, sin sku, el botón Descargas de Mobile con los archivos generales del grupo
    table.addEventListener('arq:downloads', (event) => (event.detail.sku ? this.#fillModal(event.detail.sku) : this.#fillGeneralModal()));
    root.querySelector('arq-download-modal').addEventListener('arq:download', (event) => {
      event.stopPropagation();
      this.#datasheet(event.currentTarget.dataset.sku, event.target.closest('arq-download-item'));
    });

    this.#load();
  }

  async #load() {
    const id = this.getAttribute('data-group');
    this.setAttribute('aria-busy', 'true');
    this.#status(TEXT.loading);
    let product = null;
    let failed = false;
    try {
      product = id ? await getProduct(id) : null;
      if (!product && id) {
        product = await getProductBySku(id);
        this.#bySku = Boolean(product);
      }
    } catch (error) {
      failed = true;
      console.error('[arq] ficha-producto: no se pudo cargar el catálogo', error);
    }
    this.removeAttribute('aria-busy');
    if (!product) {
      this.#status(failed ? TEXT.error : TEXT.notFound);
      return;
    }
    this.#product = product;
    this.#status('');
    // Daö, Tori Visera y el frente de PAR11 no tienen Iluminar (decisiones.md, 2026-10-23): sin toggle, y si llegó iluminado desde el listado, vuelve a Light
    const variantGroup = product.group.variantGroup ?? '';
    if (
      normalize(product.group.family) === NO_ILLUMINATION_FAMILY ||
      /^DAO-/i.test(variantGroup) ||
      product.group.id === NO_ILLUMINATION_GROUP_ID ||
      NO_ILLUMINATION_VARIANT_GROUP.test(variantGroup)
    ) {
      const toggle = this.shadowRoot.querySelector('.iluminar');
      toggle.hidden = true;
      if (toggle.checked) {
        toggle.checked = false;
        withoutThemeTransition(() => this.#applyDark(false));
      }
    }
    const querySku = new URLSearchParams(location.search).get('sku');
    const slugSku = this.#bySku ? product.variants.find((variant) => sameSku(variant.sku, id))?.sku : null;
    const sku = product.variants.find((variant) => querySku && sameSku(variant.sku, querySku))?.sku ?? slugSku;
    this.#attributes = configuratorAttributes(product.variants, product.variantAttributes);
    this.#selection = initialSelection(product.variants, this.#attributes, sku);
    this.#renderHeader();
    this.#renderStory(product.group.story);
    this.#renderInspirationText(product.group.inspiration);
    this.#buildOptions();
    this.#refreshOptions();
    // El SKU del slug o de ?sku=, si es del grupo; si no, el is_group_default.
    this.#showVariant({ updateUrl: true, sku: product.variants.find((v) => v.sku === sku)?.sku ?? product.variants.find((v) => v.isDefault)?.sku });
    // Un error de la precarga no puede cortar el resto de la ficha
    try { this.#warmVariantPhotos(product); } catch { /* es solo una optimización */ }
    this.#renderAmbient();
    this.#renderGlossary();
    this.#renderInspirationImages();
    this.#renderCollection();
    this.shadowRoot.querySelector('.page').toggleAttribute('data-ready', true);
  }

  #status(message) {
    const status = this.shadowRoot.querySelector('.status');
    status.textContent = message;
  }

  // ── Hero ──────────────────────────────────────────────────────────
  // La imagen principal del CMS (LCP) pasa a la galería: es la que muestra
  // la primera imagen de la variante (README de product-gallery).
  #moveMainImage() {
    const img = this.querySelector(':scope > img[slot="image"]');
    if (img) this.shadowRoot.querySelector('.gallery').append(img);
  }

  #renderHeader() {
    const { group, collection } = this.#product;
    const root = this.shadowRoot;
    const { crumbs, see } = headerTrail(group, collection);
    root.querySelector('.breadcrumb').replaceChildren(
      ...crumbs.map(({ label, href, menu }) => {
        const item = document.createElement('arq-breadcrumb-item');
        item.theme = 'transparent'; // va sobre la foto
        item.href = href;
        if (menu) item.dataset.arqMenu = menu;
        item.showSeparator = true;
        item.textContent = label;
        return item;
      }),
      Object.assign(document.createElement('arq-breadcrumb-item'), { current: true, theme: 'transparent', textContent: group.name }),
    );
    for (const link of root.querySelectorAll('.collection-link')) {
      link.hidden = !see;
      if (!see) continue;
      link.href = see.href;
      link.textContent = see.label;
    }
  }

  // Un grupo que reúne varios product_name («Daö Simple», «Daö Doble») muestra el de
  // la variante elegida: en el título (el h1 del CMS, que llega por slot y empieza con
  // el nombre del grupo) y en la última migaja del breadcrumb.
  #renderName(name) {
    // Varios product_name en el grupo: el de la variante. Ficha por SKU: el CMS
    // imprime el código en el h1; acá pasa al nombre del producto.
    if (!name || (!this.#bySku && !this.#product.group.variantNames)) return;
    const title = this.querySelector(':scope > [slot="title"]');
    if (title && title.textContent !== name) title.textContent = name;
    const current = this.shadowRoot.querySelector('.breadcrumb').lastElementChild;
    if (current && current.textContent !== name) current.textContent = name;
    if (this.#bySku) document.title = `${name} | Macroled ARQ`;
  }

  // ── Contraste del toggle Iluminar con la foto ─────────────────────
  #backdrops = new Map(); // foto → promesa de su copia chica decodificada
  #backdropFrame = 0;

  #watchToggleBackdrop() {
    const root = this.shadowRoot;
    const gallery = root.querySelector('.gallery');
    const schedule = () => {
      cancelAnimationFrame(this.#backdropFrame);
      this.#backdropFrame = requestAnimationFrame(() => this.#syncOverlayTones());
    };
    // load no burbujea: en captura llega el de la imagen principal (variante, miniatura o Iluminar)
    gallery.addEventListener('load', schedule, true);
    gallery.addEventListener('arq:slide', schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(gallery);
    resize.observe(root.querySelector('.iluminar'));
    resize.observe(root.querySelector('.breadcrumb'));
    schedule();
  }

  async #syncOverlayTones() {
    const root = this.shadowRoot;
    const toggle = root.querySelector('.iluminar');
    const breadcrumb = root.querySelector('.breadcrumb');
    const gallery = root.querySelector('.gallery');
    const img = gallery.currentImage;
    // src (no currentSrc): al iluminar se mide la foto nueva antes de que termine de cargar
    const src = img && !img.hidden && img.getAttribute('src') ? img.src : null;
    const measure = async (element) => {
      if (!src) return null;
      try {
        return await this.#backdropLuminance(src, img, element);
      } catch {
        return null; // la foto no se puede leer (sin CORS): queda el modo del hero
      }
    };
    const overlays = Object.entries(gallery.overlays);
    const [toggleLuminance, breadcrumbLuminance, ...overlayLuminances] = await Promise.all([
      measure(toggle),
      measure(breadcrumb),
      ...overlays.map(([, element]) => measure(element)),
    ]);
    if (src && (img.src !== src || gallery.currentImage !== img)) return; // cambió la foto mientras se medía
    // La otra versión (apagada o encendida) de esta foto, lista para Iluminar
    const shown = root.querySelector('.gallery').images.find((image) => [image.src, image.srcOn].some((url) => url && new URL(sizedImage(url, GALLERY_WIDTH), location.href).href === src));
    for (const url of [shown?.src, shown?.srcOn]) if (url) this.#backdropImage(url).catch(() => {});
    const dark = (luminance) => luminance !== null && luminance < BACKDROP_LIGHT;
    toggle.theme = dark(toggleLuminance) ? 'inverse' : 'default';
    if (toggleLuminance === null || dark(toggleLuminance)) toggle.removeAttribute('data-arq-theme');
    else toggle.setAttribute('data-arq-theme', 'light');
    if (breadcrumbLuminance === null) breadcrumb.removeAttribute('data-arq-theme');
    else breadcrumb.setAttribute('data-arq-theme', dark(breadcrumbLuminance) ? 'dark' : 'light');
    // Flechas y miniaturas (la elegida lleva el borde color/border/strong)
    overlays.forEach(([name], i) => {
      const luminance = overlayLuminances[i];
      gallery.setOverlayTone(name, luminance === null ? null : dark(luminance) ? 'dark' : 'light');
    });
  }

  // Luminancia media de la parte de la foto que tapa el elemento, con el
  // recorte de object-fit (cover, o contain con aire). Se mide sobre el
  // recuadro de la galería y no sobre el <img>: con las flechas, la foto nueva
  // todavía se está deslizando cuando se mide. null si el elemento no está
  // sobre la foto (miniaturas en Mobile, flechas ocultas). Se lee una copia
  // chica de la foto pedida con CORS (sampleSrc): la del <img> no se puede leer.
  async #backdropLuminance(src, img, element) {
    const frame = this.shadowRoot.querySelector('.gallery').frame.getBoundingClientRect();
    const area = element.getBoundingClientRect();
    if (!frame.width || !frame.height || !area.width || !area.height) return null;
    if (area.right <= frame.left || area.left >= frame.right || area.bottom <= frame.top || area.top >= frame.bottom) return null;
    const image = await this.#backdropImage(src);
    if (!image) return null;
    const style = getComputedStyle(img);
    const pad = (side) => parseFloat(style.getPropertyValue(`padding-${side}`)) || 0;
    const air = img.dataset.fit === 'air';
    const box = air
      ? { left: frame.left + pad('left'), top: frame.top + pad('top'), width: frame.width - pad('left') - pad('right'), height: frame.height - pad('top') - pad('bottom') }
      : frame;
    const scale = (air ? Math.min : Math.max)(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const left = box.left + (box.width - image.naturalWidth * scale) / 2;
    const top = box.top + (box.height - image.naturalHeight * scale) / 2;
    const canvas = document.createElement('canvas');
    canvas.width = BACKDROP_SAMPLE;
    canvas.height = BACKDROP_SAMPLE;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    // Las fotos de estudio son PNG con fondo transparente: lo transparente se
    // ve sobre el fondo de la galería (color/surface/subtle), no en negro
    context.fillStyle = getComputedStyle(img).getPropertyValue('--arq-color-surface-subtle').trim() || 'transparent';
    context.fillRect(0, 0, BACKDROP_SAMPLE, BACKDROP_SAMPLE);
    context.drawImage(
      image,
      (area.left - left) / scale,
      (area.top - top) / scale,
      area.width / scale,
      area.height / scale,
      0,
      0,
      BACKDROP_SAMPLE,
      BACKDROP_SAMPLE,
    );
    const { data } = context.getImageData(0, 0, BACKDROP_SAMPLE, BACKDROP_SAMPLE);
    let total = 0;
    for (let i = 0; i < data.length; i += 4) {
      total += 0.2126 * toLinear(data[i]) + 0.7152 * toLinear(data[i + 1]) + 0.0722 * toLinear(data[i + 2]);
    }
    return total / (data.length / 4);
  }

  // La copia chica se pide solo si la foto existe: la original ya la pidió la
  // galería (sale de la caché); si falta en la base, no se suma otro error.
  #backdropImage(src) {
    if (!this.#backdrops.has(src)) {
      const sample = sampleSrc(src);
      const load = (url, cors) => {
        const image = new Image();
        if (cors) image.crossOrigin = 'anonymous';
        image.src = url;
        return image.decode().then(() => image);
      };
      const ready = sample ? load(src, false).then(() => load(sample, true)) : Promise.resolve(null);
      ready.catch(() => this.#backdrops.delete(src)); // se reintenta la próxima vez
      this.#backdrops.set(src, ready);
    }
    return this.#backdrops.get(src);
  }

  #iluminar(dark) {
    // Solo cambian de modo el navbar y el hero: las variables del fundido van ahí (#applyDark)
    animateThemeChange(undefined, [this.shadowRoot.querySelector('.hero'), ...document.querySelectorAll('arq-navbar')]);
    this.#applyDark(dark);
  }

  #followPhotoTimer = 0;

  #followPhoto() {
    const root = this.shadowRoot;
    const elements = [root.querySelector('.breadcrumb'), root.querySelector('.iluminar'), ...Object.values(root.querySelector('.gallery').overlays)];
    const vars = {
      '--arq-theme-text-delay': '0s',
      '--arq-theme-text-duration': 'var(--arq-illumination-image-duration)',
      '--arq-theme-text-easing': 'var(--arq-illumination-image-easing)',
    };
    for (const element of elements) for (const [name, value] of Object.entries(vars)) element.style.setProperty(name, value);
    clearTimeout(this.#followPhotoTimer);
    // Se quitan al terminar (el fundido de las fotos, su adelanto y un margen de
    // motion/duration/fast), así hover y foco no se retrasan
    const page = document.documentElement;
    const ms = tokenMs(page, '--arq-illumination-image-duration') + tokenMs(page, '--arq-motion-duration-illumination-lead') + tokenMs(page, '--arq-motion-duration-fast');
    this.#followPhotoTimer = setTimeout(() => {
      for (const element of elements) for (const name of Object.keys(vars)) element.style.removeProperty(name);
    }, ms);
  }

  #applyDark(dark) {
    const hero = this.shadowRoot.querySelector('.hero');
    for (const element of [hero, ...document.querySelectorAll('arq-navbar')]) {
      if (dark) element.setAttribute('data-arq-theme', 'dark');
      else element.removeAttribute('data-arq-theme');
    }
    refreshTheme(); // el observer de theme.js no ve el cambio dentro del Shadow DOM
    // Breadcrumb y toggle están sobre la foto: su color funde con ella (misma
    // duración y curva, sin el retraso del resto de los textos), no con el texto
    // de la página, que arranca después y quedaba a destiempo (2026-10-22).
    this.#followPhoto();
    // La galería ya pasó a la otra foto: breadcrumb y toggle cambian en el mismo
    // instante que el hero (las copias para medir están precargadas), no al cargar la foto
    this.#syncOverlayTones();
    setBrowserBar(dark, document.querySelector('arq-navbar') ?? hero); // la barra del navegador sigue al navbar
  }

  // ── Configurador ──────────────────────────────────────────────────
  // Los controles se crean una vez; al elegir se actualizan selected y
  // disabled en los mismos elementos (así el foco no se pierde con las flechas).
  #buildOptions() {
    const groups = variantOptions(this.#product.variants, this.#attributes, this.#selection).map(({ attribute, options }) => {
      const info = attributeInfo(attribute);
      const group = document.createElement('arq-option-group');
      group.dataset.attribute = attribute;
      group.label = info.label;
      const swatches = info.control === 'swatches';
      const parent = swatches ? document.createElement('arq-swatch-picker') : group;
      if (swatches) {
        group.type = 'swatches';
        group.append(parent);
      }
      for (const option of options) {
        const item = document.createElement(swatches ? 'arq-swatch' : 'arq-option-tile');
        item.value = option.value;
        item.textContent = option.value;
        if (!swatches) item.toggleAttribute('compact', true); // 14 px Medium
        // Imagen del acabado (data/finishes.js); sin imagen, el swatch muestra el neutro.
        const src = swatches ? this.#product.finishImages?.[option.value] : null;
        if (src) item.src = src;
        item.hidden = option.disabled;
        parent.append(item);
      }
      group.hidden = options.every((option) => option.disabled);
      return group;
    });
    this.shadowRoot.querySelector('.options').replaceChildren(...groups);
  }

  #refreshOptions() {
    const root = this.shadowRoot;
    for (const { attribute, options } of variantOptions(this.#product.variants, this.#attributes, this.#selection)) {
      const items = root.querySelectorAll(`.options [data-attribute="${CSS.escape(attribute)}"] :is(arq-swatch, arq-option-tile)`);
      items.forEach((item, i) => {
        item.selected = options[i].selected;
        item.disabled = options[i].disabled;
        item.hidden = options[i].disabled;
      });
      const group = root.querySelector(`.options [data-attribute="${CSS.escape(attribute)}"]`);
      group.hidden = options.every((option) => option.disabled);
      // Color: el acabado elegido junto a la etiqueta (la muestra no tiene texto)
      if (group?.type === 'swatches') group.value = options.find((option) => option.selected)?.value ?? '';
    }
  }

  // sku: el SKU pedido (apertura de la ficha). Sin él, el que coincide con los
  // atributos elegidos. Un grupo sin variant_attributes no tiene selección: el
  // SKU manda (con la selección vacía findVariant daría siempre el primero).
  // Primera foto de cada variante, apagada y encendida, pedida de a una cuando la
  // página está quieta: al cambiar de módulos o potencia ya está en la caché (la
  // primera vez, el CloudFront tarda cerca de 1 s en generar cada tamaño). Con
  // «ahorrar datos» no se hace.
  #warmVariantPhotos({ group }) {
    if (navigator.connection?.saveData) return;
    const urls = group.variants.slice(0, 40).flatMap((v) => [v.images?.gallery?.[0] ?? v.images?.studio, v.images?.galleryOn?.[0] ?? v.images?.studioOn])
      .filter(Boolean).map((url) => sizedImage(url, GALLERY_WIDTH));
    const queue = [...new Set(urls)];
    const next = () => {
      const url = queue.shift();
      if (!url || !this.isConnected) return;
      const img = new Image();
      img.onload = img.onerror = () => setTimeout(next, 80);
      img.src = url;
    };
    setTimeout(next, 1500);
  }

  #showVariant({ updateUrl = false, sku = null } = {}) {
    const { group, variants } = this.#product;
    const chosen = Object.keys(this.#selection).length ? findVariant(variants, this.#selection) : null;
    const variant = variants.find((v) => v.sku === sku) ?? chosen ?? variants.find((v) => v.isDefault) ?? variants[0];
    if (!variant || variant.sku === this.#sku) return;
    this.#sku = variant.sku;
    const details = variantDetails(group, variant.sku);
    const root = this.shadowRoot;

    root.querySelector('.sku').textContent = details.sku;
    this.#renderName(details.name);
    const description = root.querySelector('.variant-description');
    description.textContent = details.description ?? '';
    description.hidden = !details.description;
    this.#renderKeyData(details.keyData);
    // Fotos de estudio con aire, salvo los cortes en zoom. Afo, Mizu y Kiri
    // llenan el recuadro (crop: el producto grande no se achica). Mini Tori:
    // entera, sin el margen del aire (contain).
    const gallery = root.querySelector('.gallery');
    gallery.toggleAttribute('zoom', hasZoomPhotos(group));
    gallery.toggleAttribute('crop', ZOOM_ALWAYS.includes(plain(group.name)));
    gallery.toggleAttribute('contain', CONTAIN_GROUPS.includes(plain(group.name)));
    root.querySelector('.gallery').images = details.images;
    // Copias para medir el brillo de la primera foto, apagada y encendida: así
    // el toggle cambia junto con la foto al iluminar
    for (const src of [details.images?.[0]?.src, details.images?.[0]?.srcOn]) if (src) this.#backdropImage(src).catch(() => {});
    this.#renderSpecs(details.sections, details.cota, details.name);
    this.#renderCompatibles();
    const compare = root.querySelector('.compare');
    compare.checked = root.querySelector('.compare-bar').has(details.sku);

    if (updateUrl) {
      const url = new URL(location.href);
      if (this.#bySku && url.pathname.startsWith('/demo/')) {
        url.searchParams.set('group', skuSlug(variant.sku));
        url.searchParams.delete('sku');
      } else if (this.#bySku) {
        const parts = url.pathname.replace(/\/$/, '').split('/');
        parts[parts.length - 1] = skuSlug(variant.sku);
        url.pathname = parts.join('/');
        url.searchParams.delete('sku');
      } else {
        url.searchParams.set('sku', variant.sku);
      }
      history.replaceState(history.state, '', url);
    }
    this.emit('variant', { sku: variant.sku });
  }

  // banda de datos clave (valor grande, etiqueta chica)
  #renderKeyData({ items }) {
    const root = this.shadowRoot;
    const list = root.querySelector('.keydata');
    list.hidden = !items.length;
    list.replaceChildren(...items.map(({ field, label, value }) => {
      const cell = document.createElement('div');
      cell.className = 'keydata-item';
      const term = document.createElement('dt');
      term.className = 'keydata-label role-label';
      const help = fieldHelp(field);
      if (help) term.append(infoTip({ label, help }));
      else term.textContent = label;
      const detail = document.createElement('dd');
      detail.className = 'keydata-value role-body-xl-light';
      // temperatura de color: puntito del color de la luz antes del valor
      const dotColor = field === 'temperatura_color' ? temperatureColor(value) : null;
      if (dotColor) {
        const dot = document.createElement('span');
        dot.className = 'keydata-dot';
        dot.style.backgroundColor = dotColor;
        dot.setAttribute('aria-hidden', 'true');
        detail.append(dot);
      }
      detail.append(value);
      cell.append(term, detail);
      return cell;
    }));
  }

  // Pestañas (tab, como el mega-menu): «Especificaciones» con un acordeón por
  // grupo (lumínicas, eléctricas, materiales e instalación) e «Información
  // comercial» con su lista. En la colección Daö se suma «Configurador»
  // (arq-dao-configurator): se crea una vez. El SKU de la ficha queda
  // preseleccionado y, al cambiar de variante, vuelve a esa pieza. Al cambiar
  // de variante queda la pestaña elegida y abiertas las mismas secciones; la
  // primera vez, todas (Desktop y Mobile). Una pestaña sin datos
  // no se muestra (src/data/attributes.js).
  #specTab = 'specs';

  #specList(section, columns = true) {
    const list = document.createElement('arq-spec-list');
    list.columns = columns;
    for (const row of section.rows) {
      const spec = document.createElement('arq-spec-row');
      const label = document.createElement('span');
      label.slot = 'label';
      const help = fieldHelp(row.field);
      if (help) label.append(infoTip({ label: row.label, help }));
      else label.textContent = row.label;
      spec.append(label, String(row.value));
      list.append(spec);
    }
    return list;
  }

  // Dibujo con cotas (cotas_img). Si no carga, no queda un hueco. En Mobile se
  // toca para verlo en grande, en el visor de fotos (2026-10-29).
  #cotaImage(src, name) {
    const img = image(src, `Cotas de ${name}`, 'cota');
    img.addEventListener('error', () => (img.hidden = true));
    img.draggable = false;
    cotaExpandable(img);
    const open = () => {
      if (COTA_EXPANDS.matches) this.#photoViewer().open(0, img, [{ src: img.currentSrc || img.src, alt: img.alt, original: true }]);
    };
    img.addEventListener('click', open);
    img.addEventListener('keydown', (event) => {
      if ((event.key === 'Enter' || event.key === ' ') && COTA_EXPANDS.matches) {
        event.preventDefault();
        open();
      }
    });
    // Los dibujos tienen medidas y textos a escalas distintas: con el mismo alto o el mismo ancho,
    // unos se leen enormes y otros diminutos. Todos con la misma superficie (el cuadrado de
    // layout/pdf-cover-image): el ancho sale de su proporción, y el tamaño de los textos queda parejo.
    img.addEventListener('load', () => {
      const side = parseFloat(getComputedStyle(img).getPropertyValue('--arq-layout-pdf-cover-image'));
      if (!side || !img.naturalWidth || !img.naturalHeight) return;
      img.style.width = `${img.naturalWidth * Math.sqrt((side * side) / (img.naturalWidth * img.naturalHeight))}px`;
    });
    return img;
  }

  #renderSpecs(sections, cota, name) {
    const root = this.shadowRoot;
    const tablist = root.querySelector('.spec-tabs');
    const panels = root.querySelector('.spec-panels');
    const previous = [...panels.querySelectorAll('arq-accordion-item')];
    const technical = sections.filter((section) => section.id !== 'comercial');
    const open = previous.length ? new Set(previous.filter((item) => item.open).map((item) => item.dataset.section)) : new Set(technical.map((section) => section.id));

    const accordionOf = (list, isOpen) => {
      const accordion = document.createElement('div');
      accordion.className = 'accordion';
      for (const section of list) {
        const item = document.createElement('arq-accordion-item');
        item.dataset.section = section.id;
        item.open = isOpen(section);
        const title = document.createElement('span');
        title.slot = 'title';
        title.textContent = section.id === 'comercial' ? TEXT.commercial : section.label;
        if (section.id === 'materiales' && cota) {
          // Las filas en una sola columna a la izquierda y el dibujo con cotas a la derecha (apilados hasta 1023 px)
          const body = document.createElement('div');
          body.className = 'with-cota';
          body.append(this.#specList(section, false), this.#cotaImage(cota, name));
          item.append(title, body);
        } else {
          item.append(title, this.#specList(section));
        }
        accordion.append(item);
      }
      return accordion;
    };
    const accordion = accordionOf(technical, (section) => open.has(section.id));
    const commercial = sections.find((section) => section.id === 'comercial');

    const tabs = [
      technical.length && { id: 'specs', label: 'Especificaciones', content: accordion },
      commercial && { id: 'commercial', label: commercial.label, content: accordionOf([commercial], () => !previous.length || open.has('comercial')) },
    ].filter(Boolean);
    if (!tabs.some((tab) => tab.id === this.#specTab)) this.#specTab = tabs[0]?.id;

    tablist.replaceChildren(
      ...tabs.map((tab) => {
        const el = document.createElement('arq-tab');
        el.id = `spec-tab-${tab.id}`;
        el.value = tab.id;
        el.setAttribute('aria-controls', `spec-panel-${tab.id}`);
        el.selected = tab.id === this.#specTab;
        el.textContent = tab.label;
        return el;
      }),
    );
    panels.replaceChildren(
      ...tabs.map((tab) => {
        const panel = document.createElement('div');
        panel.className = 'spec-panel';
        panel.id = `spec-panel-${tab.id}`;
        panel.dataset.tab = tab.id;
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', `spec-tab-${tab.id}`);
        panel.hidden = tab.id !== this.#specTab;
        panel.append(tab.content);
        return panel;
      }),
    );
    tablist.hidden = tabs.length < 2;
    // Variante sin ningún dato técnico: sin el bloque (quedaba su padding en blanco)
    root.querySelector('.details').hidden = !tabs.length;
  }

  // «Accesorios y lámparas compatibles» de las fichas de Daö y, en la ficha de la
  // lámpara, su «Accesorio requerido» (el frente). Salen de las relaciones del
  // configurador (src/data/dao-config.js). Si no se pueden traer, no se muestra.
  #compatibleRequest = 0;

  // Muestra uno de los títulos de la sección (clase del <span>) y oculta los demás
  #compatibleTitle(section, shown) {
    for (const name of ['compatible-title', 'accessory-title', 'accessory-compatible-title', 'product-compatible-title']) {
      section.querySelector(`.${name}`).hidden = name !== shown;
    }
  }

  async #renderCompatibles() {
    const section = this.shadowRoot.querySelector('.compatible');
    const request = ++this.#compatibleRequest;
    const inline = this.shadowRoot.querySelector('.config-cta-inline');
    if (this.#product.collection?.id !== 'dao' && !this.#sku?.startsWith('PAR11-')) {
      // Fuera de Daö y PAR11 (catalog.js · ACCESSORIES): «Accesorio compatible» si el producto tiene
      // accesorios, o «Producto compatible» si es el accesorio de otro
      const { accessories = [], related = [] } = this.#product;
      this.#compatibleTitle(section, accessories.length ? 'accessory-compatible-title' : related.length ? 'product-compatible-title' : null);
      section.items = accessories.length ? accessories : related;
      inline.hidden = true;
      return;
    }
    try {
      const { model, hrefs } = await getDaoConfigurator();
      if (request !== this.#compatibleRequest) return;
      const { kind, items } = compatibleProducts(model, hrefs, this.#sku);
      this.#compatibleTitle(section, { accessory: 'accessory-title', product: 'product-compatible-title' }[kind] ?? 'compatible-title');
      inline.hidden = kind !== 'compatible';
      section.items = items;
    } catch (error) {
      console.error('[arq] productos compatibles: no se pudieron cargar', error);
      if (request === this.#compatibleRequest) {
        section.items = [];
        inline.hidden = true;
      }
    }
  }

  #showSpecTab(id) {
    const root = this.shadowRoot;
    this.#specTab = id;
    for (const tab of root.querySelectorAll('.spec-tabs arq-tab')) tab.selected = tab.value === id;
    for (const panel of root.querySelectorAll('.spec-panel')) panel.hidden = panel.dataset.tab !== id;
  }

  #pickerRequest = 0;

  // Productos del compare-picker con la búsqueda del modal; los de la barra
  // salen como Agregado (y con 3, el resto Disabled).
  async #loadPicker() {
    const root = this.shadowRoot;
    const picker = root.querySelector('.picker');
    const selected = root.querySelector('.compare-bar').items.map((item) => item.sku);
    const request = ++this.#pickerRequest;
    picker.count = selected.length;
    try {
      const { items } = await listCompareCandidates({ ...picker.search, selected });
      if (request === this.#pickerRequest) picker.items = items;
    } catch (error) {
      console.error('[arq] compare-picker: no se pudo cargar el catálogo', error);
      if (request === this.#pickerRequest) picker.showError();
    }
  }

  #compareItem() {
    const { group } = this.#product;
    const details = variantDetails(group, this.#sku);
    // El nombre de la variante («Daö Doble»), como el <h1>, no el del grupo
    return { sku: this.#sku, name: details.name || group.name, meta: this.#sku, image: details.images?.[0]?.src ?? null };
  }

  // Abre /datasheet?sku=SKU (src/pdf/ficha-tecnica.js, enganchado en main.js).
  // La promesa de detail.pending termina al abrir la pestaña: el botón queda
  // en Loading hasta entonces. Si el navegador bloquea la pestaña, se descarga
  // el PDF y, si eso falla, form-message Error debajo del botón (o de la ficha
  // técnica en el modal del glosario); se borra al volver a intentar.
  #datasheet(sku, button = null) {
    if (!sku) return;
    const inModal = Boolean(button?.closest('arq-download-modal'));
    const message = this.shadowRoot.querySelector(inModal ? 'arq-download-modal .datasheet-error' : '.buy .datasheet-error');
    message.textContent = '';
    const detail = { sku };
    this.emit('datasheet', detail);
    if (!detail.pending) return;
    detail.pending.catch(() => (message.textContent = TEXT.datasheetError));
    if (!button) return;
    button.loadingLabel = TEXT.generating;
    button.loading = true;
    const done = () => (button.loading = false);
    detail.pending.then(done, done);
  }

  // Un solo visor por ficha (un solo <dialog>): lo arma la galería de ambiente
  // o, si está apagada, la primera vez que se amplía la cota.
  #photoViewer() {
    this.#viewer ??= new PhotoViewer(this.shadowRoot, () => []);
    return this.#viewer;
  }

  // ── Galería de ambiente ───────────────────────────────────────────
  #renderAmbient() {
    const { group, images } = this.#product;
    const root = this.shadowRoot;
    const ambient = root.querySelector('.ambient');
    root.querySelector('.ambient-block').hidden = !SHOW_AMBIENT_GALLERY || !images.ambient.length;
    if (!SHOW_AMBIENT_GALLERY) return;
    this.#viewer?.close();
    ambient.replaceChildren(...images.ambient.map((src, i) => {
      const img = image(src, `${group.name}, ambiente ${i + 1}`);
      img.tabIndex = 0; img.draggable = false; img.setAttribute('role', 'button');
      img.setAttribute('aria-label', `Ampliar ${img.alt}`);
      // Si la foto no existe en el servidor, no queda una imagen rota: se quita y,
      // si no queda ninguna, se oculta el bloque.
      img.addEventListener('error', () => {
        img.remove();
        ambient.dispatchEvent(new Event('scroll'));
        if (!ambient.querySelector('img')) root.querySelector('.ambient-block').hidden = true;
      });
      return img;
    }));
    ambient.scrollLeft = 0;
    ambient.dispatchEvent(new Event('scroll'));
  }

  // Avance nativo como Destacados; arrastrar desplaza y clic abre la foto.
  #setupAmbient() {
    if (!SHOW_AMBIENT_GALLERY) return;
    const root = this.shadowRoot;
    const scroller = root.querySelector('.ambient');
    const photos = () => [...scroller.querySelectorAll('img')].map(img => ({ src: img.currentSrc || img.src, alt: img.alt }));
    this.#viewer = new PhotoViewer(root, photos, open => { if (this.#ambientRail) this.#ambientRail.blocked = open; });
    this.#ambientRail = new HorizontalRail(this, scroller, {
      autoplay: true,
      open: event => {
        const img = event.composedPath().find(node => node.localName === 'img');
        if (img) this.#viewer.open([...scroller.children].indexOf(img), img);
      },
    });
    const prev = root.querySelector('.ambient-prev');
    const next = root.querySelector('.ambient-next');
    const sync = () => {
      prev.disabled = scroller.scrollLeft <= 1;
      next.disabled = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 1;
    };
    scroller.addEventListener('scroll', sync, { passive: true });
    scroller.addEventListener('arq:rail-resize', sync);
    scroller.addEventListener('keydown', event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault(); this.#ambientRail.go(event.key === 'ArrowLeft' ? -1 : 1);
      } else if (event.key === 'Enter' || event.key === ' ') {
        const index = [...scroller.children].indexOf(event.target);
        if (index >= 0) { event.preventDefault(); this.#viewer.open(index, event.target); }
      }
    });
    prev.addEventListener('click', () => this.#ambientRail.go(-1));
    next.addEventListener('click', () => this.#ambientRail.go(1));
  }

  // ── Descripción ───────────────────────────────────────────────────
  // STORY (solo de los datos) se arma en el DOM de la página: la primera línea
  // es el título (<h2>, con o sin «## »), los demás «## » → <h3>,
  // «- » → <li> de un <ul>, el resto <p>.
  #renderStory(story) {
    for (const old of this.querySelectorAll(':scope > [slot="story-title"], :scope > [slot="story-text"], :scope > [slot="story-list"]')) old.remove();
    if (!SHOW_STORY_PARALLAX) return;
    const lines = String(story ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
    const nodes = [];
    let list = null;
    for (const line of lines) {
      const item = line.match(/^[-–•]\s+(.*)$/);
      if (item) {
        list ??= Object.assign(document.createElement('ul'), { slot: 'story-list' });
        list.append(Object.assign(document.createElement('li'), { textContent: item[1] }));
        continue;
      }
      const heading = line.startsWith('## ');
      const first = !nodes.length;
      const node = document.createElement(first ? 'h2' : heading ? 'h3' : 'p');
      node.slot = first ? 'story-title' : 'story-text';
      node.textContent = heading ? line.slice(3).trim() : line;
      nodes.push(node);
    }
    this.append(...nodes, ...(list ? [list] : []));
    this.#storyHasText = nodes.length > 0 || Boolean(list);
    this.#syncStory();
  }

  // La sección se muestra si hay texto (y entonces la foto, si hay); sin texto no hay sección
  #syncStory() {
    const root = this.shadowRoot;
    const { images, collection } = this.#product ?? {};
    const story = root.querySelector('.story');
    story.hidden = !this.#storyHasText;
    const bg = root.querySelector('.story-bg');
    bg.hidden = !images?.description;
    if (images?.description) {
      const img = bg.querySelector('img');
      img.onerror = () => { bg.hidden = true; }; // foto inexistente: la sección queda sin fondo
      img.src = images.description;
    }
    const link = root.querySelector('.story-link');
    link.hidden = !collection;
    if (collection) {
      link.href = categoryHref({ collection: collection.id }); // la navegación de sus productos
      link.textContent = `Ver colección ${collection.name}`;
    }
  }

  // ── Glosario ──────────────────────────────────────────────────────
  #renderGlossary() {
    const { group, glossary, files } = this.#product;
    const table = this.shadowRoot.querySelector('.table');
    table.label = `Variantes de ${group.name}`;
    table.data = glossary;
    table.replaceChildren(
      ...files.map((file) => {
        const button = document.createElement('arq-button');
        button.slot = 'downloads';
        button.type = 'outline';
        button.showIcon = true;
        // Se abren en otra pestaña (son PDF), como download-item
        button.icon = 'arrow-up-right';
        button.href = file.href;
        button.target = '_blank';
        button.textContent = file.label;
        return button;
      }),
    );
  }

  // Mismo modal que Descargas (show-product: miniatura, SKU y variante): la
  // ficha técnica es un download-item Featured y los archivos, Default.
  #fillModal(sku) {
    const { group, variantAttributes } = this.#product;
    const modal = this.shadowRoot.querySelector('arq-download-modal');
    const details = variantDetails(group, sku);
    modal.dataset.sku = sku;
    modal.sku = sku;
    modal.thumb = details.images[0]?.src ?? null;
    modal.meta = variantAttributes.map((field) => details.values[field]).filter(Boolean).join(', ');
    const featured = document.createElement('arq-download-item');
    featured.emphasis = 'featured';
    featured.textContent = TEXT.datasheet;
    const items = details.downloads.map((file) => {
      const item = document.createElement('arq-download-item');
      item.href = file.href;
      item.textContent = file.label;
      return item;
    });
    for (const item of modal.querySelectorAll(':scope > arq-download-item')) item.remove();
    modal.querySelector('.datasheet-error').textContent = '';
    modal.append(featured, ...items);
  }

  // Archivos generales del grupo (los de la barra del glosario en Desktop): la
  // misma hoja sin sku (download-modal oculta el producto) y sin ficha técnica.
  #fillGeneralModal() {
    const modal = this.shadowRoot.querySelector('arq-download-modal');
    delete modal.dataset.sku;
    modal.sku = null;
    modal.thumb = null;
    modal.meta = null;
    const items = this.#product.files.map((file) => {
      const item = document.createElement('arq-download-item');
      item.href = file.href;
      item.textContent = file.label;
      return item;
    });
    for (const item of modal.querySelectorAll(':scope > arq-download-item')) item.remove();
    modal.querySelector('.datasheet-error').textContent = '';
    modal.append(...items);
  }

  // ── Inspiración ───────────────────────────────────────────────────
  // Solo el texto de los datos: si falta, se quita el del HTML.
  #renderInspirationText(text) {
    let element = this.querySelector(':scope > [slot="inspiration"]');
    if (!text || !SHOW_INSPIRATION) {
      element?.remove();
      return;
    }
    if (!element) {
      element = document.createElement('p');
      element.slot = 'inspiration';
      this.append(element);
    }
    element.textContent = text;
  }

  #syncInspiration() {
    const root = this.shadowRoot;
    const text = root.querySelector('slot[name="inspiration"]').assignedElements().length > 0;
    const images = root.querySelector('.inspiration-images').children.length > 0;
    root.querySelector('.inspiration').hidden = !SHOW_INSPIRATION || (!text && !images);
  }

  // Fotos de ambiente del grupo, sin la del parallax (ambient_6): ambient_2_on, 3_on, 4, 5 y 7.
  // La galería toma todas; la inspiración, las dos últimas. TODO (datos): cuando haya más fotos o un
  // video (video_inspiration), se reparten distinto.
  #pool() {
    return this.#product.images.ambient;
  }

  // Video de inspiración (video_inspiration). Sin video, una foto ocupa su lugar.
  #video(src, alt) {
    const url = this.#product.group.video;
    if (!url) return image(src, alt, 'media-wide');
    const video = document.createElement('video');
    video.src = url;
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.className = 'media-wide';
    video.setAttribute('aria-label', alt);
    return video;
  }

  #renderInspirationImages() {
    if (!SHOW_INSPIRATION) return;
    const { group } = this.#product;
    const [, , , d, e] = this.#pool();
    const nodes = [d && this.#video(d, `${group.name}, video`), e && image(e, `${group.name}, inspiración`, 'media-portrait')];
    this.shadowRoot.querySelector('.inspiration-images').replaceChildren(...nodes.filter(Boolean));
    this.#syncInspiration();
  }

  // ── Explora la colección ──────────────────────────────────────────
  #renderCollection() {
    const { family } = this.#product;
    const section = this.shadowRoot.querySelector('.collection');
    section.hidden = !family.length;
    const cards = section.querySelector('.cards');
    const elements = family.map(productCard);
    this.#collectionReveal?.disconnect();
    cards.replaceChildren(...elements);
    // Las cards entran al hacer scroll como las de Productos (src/base/reveal.js)
    this.#collectionReveal = reveal(elements);
    // El tamaño de cada card también cambia lo que hay para desplazar
    this.#collectionResize?.disconnect();
    this.#collectionResize?.observe(cards);
    for (const card of cards.children) this.#collectionResize?.observe(card);
    this.#syncCollectionControls();
  }

  // Las flechas solo si el carrusel desborda: con todas las cards a la vista no hay nada que recorrer
  #syncCollectionControls() {
    const root = this.shadowRoot;
    const cards = root.querySelector('.cards');
    root.querySelector('.collection-controls').hidden = cards.scrollWidth <= cards.clientWidth + 1;
  }
}

// Migas de la ficha (hasta 3, sin Inicio: va sobre la foto). Siempre salen
// de Productos, como las del listado. Una luminaria sigue a su familia.
// Una lámpara o artefacto sigue a su macrofamilia y, si tiene, a su subfamilia.
const PRODUCTS_CRUMB = { label: 'Productos', href: '/arq/productos' };

function headerTrail(group, collection) {
  const lamps = group.environment?.includes(LAMPS_ENVIRONMENT) && !group.environment.some((env) => env === 'Interior' || env === 'Exterior');
  if (lamps) {
    const crumbs = [PRODUCTS_CRUMB, { label: 'Lámparas y artefactos', href: categoryHref({ environment: LAMPS_ENVIRONMENT }) }];
    if (group.application) crumbs.push({ label: group.application, href: categoryHref({ environment: LAMPS_ENVIRONMENT, application: group.application }) });
    return { crumbs };
  }
  const family = group.family?.trim();
  if (family) {
    const href = categoryHref({ family });
    return {
      crumbs: [PRODUCTS_CRUMB, { label: family, href }],
      see: { href, label: `Ver colección ${family}` },
    };
  }
  if (collection) {
    const href = categoryHref({ collection: collection.id });
    return {
      crumbs: [PRODUCTS_CRUMB, { label: collection.name, href }],
      see: { href, label: `Ver colección ${collection.name}` },
    };
  }
  return { crumbs: [PRODUCTS_CRUMB] };
}

function image(src, alt, className = '') {
  const img = document.createElement('img');
  img.src = src;
  if (className) img.className = className;
  img.alt = alt;
  img.loading = 'lazy';
  return img;
}

// Las otras familias de la colección usan la misma product-card que Productos y
// Colecciones: imágenes de reposo y hover (también con Iluminar), acabados y link.
function productCard(data) {
  const card = document.createElement('arq-product-card');
  card.href = data.href;
  card.family = data.family;
  card.image = data.image;
  card.imageHover = data.imageHover;
  card.imageLit = data.imageLit;
  card.imageHoverLit = data.imageHoverLit;
  const name = document.createElement('h3');
  name.slot = 'name';
  name.textContent = data.name;
  card.append(name);
  appendSpecs(card, data.specs);
  appendFinishes(card, data.finishes);
  return card;
}

ArqFichaProducto.define();

export { ArqFichaProducto };
