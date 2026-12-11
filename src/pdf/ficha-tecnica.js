// Ficha técnica en PDF: la genera en el navegador y la abre en
// /datasheet?sku=SKU (el SKU en mayúscula). La pestaña muestra el PDF; la
// dirección no pasa a blob:.
//
//   import { openDatasheet } from '../pdf/ficha-tecnica.js';
//   button.addEventListener('click', () => openDatasheet('KA 500 12W N WW'));
//
// main.js la llama con cada arq:datasheet { sku } (ficha de producto y
// Descargas). Datos: src/data/catalog.js (getDatasheet). Diseño y paginado:
// ficha-tecnica-doc.js.
//
// pdfmake y Albert Sans se cargan de jsDelivr al primer clic (src/config.js) y
// no entran en dist/arq.js. Las imágenes se leen con CORS y se pasan por un
// canvas (pdfmake solo acepta JPEG y PNG; las fotos pueden venir en WebP):
// S3 no manda Access-Control-Allow-Origin, así que se piden al CloudFront que
// sirve los mismos archivos con CORS (config.images.pdfBase). Si no cargan,
// pdf-cover sale con el fondo sin foto, o sin el recuadro de cotas.

import { config } from '../config.js';
import { getDatasheet } from '../data/catalog.js';
import { PRINT_TOKENS as T } from '../styles/print-tokens.js';
import { COTA_INSET, COVER_MEDIA, FONT_WEIGHTS, PHOTO_BACKGROUND, buildDatasheet, cotaWidth, fontName } from './ficha-tecnica-doc.js';

// Resolución de la foto de pdf-cover: 2,5 × los px de Figma (unos 240 dpi en
// A4). El dibujo de cotas, a 4 × (unos 380 dpi): tiene líneas de 1 px y
// medidas en letra chica.
const IMAGE_SCALE = 2.5;
const COTA_SCALE = 4;
const IMAGE_QUALITY = 0.9;

let library = null;

// pdfmake con Albert Sans, una sola vez por página. También lo usa la
// configuración de Daö (configuracion.js).
export function loadLibrary() {
  library ??= import(/* @vite-ignore */ config.pdf.pdfmakeUrl).then(({ default: pdfMake }) => {
    const fonts = {};
    for (const weight of FONT_WEIGHTS) {
      const url = config.pdf.fontUrl.replace('{weight}', weight);
      fonts[fontName(weight)] = { normal: url, bold: url, italics: url, bolditalics: url };
    }
    pdfMake.addFonts(fonts);
    // Solo se descargan la fuente y las imágenes ya convertidas a data URL.
    pdfMake.setUrlAccessPolicy((url) => url.startsWith(config.pdf.fontUrl.split('{weight}')[0]));
    return pdfMake;
  });
  library.catch(() => (library = null)); // un error permite reintentar
  return library;
}

// La imagen se pide al CloudFront, que manda CORS (S3 no): config.images.pdfBase.
// Una imagen de otro servidor se pide tal cual. format: el formato en que la
// devuelve el CloudFront.
function corsSrc(src, sizePx, format) {
  const { sampleFrom, pdfBase } = config.images;
  if (!src.startsWith(sampleFrom)) return src;
  return pdfBase.replaceAll('{size}', Math.round(sizePx)).replace('{format}', format) + src.slice(sampleFrom.length);
}

/**
 * Imagen de un tamaño en px, lista para pdfmake: { image: dataUrl, width } o
 * null si no carga.
 *   widthPx: un número o, si el ancho depende de la imagen, una función de su
 *     proporción (ancho / alto) que devuelve el ancho. maxPx: el lado más
 *     largo posible, para pedirla al CloudFront a ese tamaño.
 *   fit: 'contain' la muestra entera (foto y cotas); 'cover' recorta para llenar.
 *   background: color de fondo (los PNG de estudio son transparentes).
 *   type: 'image/jpeg' para fotos; 'image/png' para el dibujo de líneas.
 *   request: formato en que se pide al CloudFront. Las fotos van en webp:
 *     conserva la transparencia de los PNG de estudio, que en jpeg el
 *     CloudFront pinta de negro antes de que el canvas ponga el fondo.
 */
export function fitImage(src, widthPx, heightPx, { maxPx = Math.max(Number(widthPx) || 0, heightPx), fit = 'contain', background, scale: density = IMAGE_SCALE, type = 'image/jpeg', request = 'webp' } = {}) {
  if (!src) return Promise.resolve(null);
  src = corsSrc(src, maxPx * density, request);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const width = typeof widthPx === 'function' ? widthPx(img.naturalWidth / img.naturalHeight) : widthPx;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * density);
        canvas.height = Math.round(heightPx * density);
        const context = canvas.getContext('2d');
        context.fillStyle = background;
        context.fillRect(0, 0, canvas.width, canvas.height);
        const ratios = [canvas.width / img.naturalWidth, canvas.height / img.naturalHeight];
        const scale = fit === 'cover' ? Math.max(...ratios) : Math.min(...ratios);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        context.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        resolve({ image: canvas.toDataURL(type, IMAGE_QUALITY), width });
      } catch (error) {
        // Canvas «tainted»: la imagen no tiene CORS.
        console.warn('[arq] ficha técnica: la imagen no se puede usar en el PDF (¿falta CORS en el servidor de imágenes?)', src, error);
        resolve(null);
      }
    };
    img.onerror = () => {
      console.warn('[arq] ficha técnica: no se pudo cargar la imagen', src);
      resolve(null);
    };
    img.src = src;
  });
}

// El SKU es un identificador opaco (puede tener espacios o paréntesis): para el
// nombre del archivo queda solo lo seguro.
const safeSku = (sku) => String(sku).replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '');
const fileName = (sku) => `${safeSku(sku).toUpperCase()}.pdf`;

/** URL de la ficha técnica: /datasheet?sku=SKU, con el SKU en mayúscula. */
export function datasheetHref(sku) {
  const params = new URLSearchParams({ sku: String(sku).trim().toUpperCase() });
  // La demo (?data=datasheet-error) tiene que llegar a la pestaña que genera.
  if (import.meta.env.DEV) {
    const data = new URLSearchParams(location.search).get('data');
    if (data) params.set('data', data);
  }
  return `/datasheet?${params}`;
}

/** La página actual es la ficha técnica (en el sitio o en la demo). */
export function isDatasheetPage() {
  const path = decodeURIComponent(location.pathname).replace(/\/$/, '');
  return path === '/datasheet' || path === '/demo/datasheet.html';
}

/** Documento de pdfmake de un SKU, listo para generar. null si el SKU no existe. */
export async function datasheetDocument(sku) {
  const data = await getDatasheet(sku);
  if (!data) return null;
  const [photo, cota] = await Promise.all([
    // Foto en un cuadrado, entera.
    fitImage(data.image, COVER_MEDIA, COVER_MEDIA, { background: T[`color/${PHOTO_BACKGROUND}`] }),
    // Cotas del alto de la foto; un dibujo horizontal se ensancha (cotaWidth).
    // El dibujo (PNG con fondo blanco) se pide y se guarda en PNG: el JPEG
    // ensucia las líneas finas.
    // Con COTA_INSET de aire alrededor: se pide del tamaño del dibujo.
    fitImage(data.cota, (aspect) => cotaWidth(aspect) - 2 * COTA_INSET, COVER_MEDIA - 2 * COTA_INSET, {
      maxPx: cotaWidth(Infinity) - 2 * COTA_INSET,
      background: T['color/surface/default'],
      scale: COTA_SCALE,
      type: 'image/png',
      request: 'png',
    }),
  ]);
  return { data, definition: buildDatasheet(data, { image: photo?.image ?? null, cota }) };
}

const pending = new Map();

// pdfmake 0.3: getBlob() devuelve una promesa. Versiones anteriores llaman al callback.
function pdfBlob(pdf) {
  return new Promise((resolve, reject) => {
    try {
      const result = pdf.getBlob((blob) => resolve(blob));
      if (result && typeof result.then === 'function') result.then(resolve, reject);
    } catch (error) {
      reject(error);
    }
  });
}

async function readyPdf(sku) {
  const [pdfMake, result] = await Promise.all([loadLibrary(), datasheetDocument(sku)]);
  if (!result) throw new Error(`el SKU «${sku}» no está en el catálogo`);
  // El visor nombra el archivo guardado con el título del PDF.
  result.definition.info.title = safeSku(result.data.sku).toUpperCase();
  return pdfMake.createPdf(result.definition);
}

async function downloadDatasheet(sku) {
  if (pending.has(sku)) return pending.get(sku);
  const job = readyPdf(sku).then((pdf) => pdf.download(fileName(sku))).finally(() => pending.delete(sku));
  pending.set(sku, job);
  return job;
}

/**
 * Abre la ficha técnica en una pestaña nueva, en /datasheet?sku=SKU.
 * Hay que llamarla dentro del clic: si no, el navegador la bloquea. Si la
 * bloquea igual, el PDF se descarga. La página nueva genera el PDF y lo
 * muestra sin cambiar la dirección a blob:.
 */
export function openDatasheet(sku) {
  const tab = window.open(datasheetHref(sku), '_blank');
  if (tab) return Promise.resolve();
  return downloadDatasheet(sku);
}

/**
 * Página /datasheet: genera el PDF del ?sku= y lo muestra a pantalla completa.
 * La dirección queda en /datasheet?sku=SKU (mayúscula).
 */
export async function mountDatasheetPage() {
  const params = new URLSearchParams(location.search);
  const raw = params.get('sku')?.trim() ?? '';
  const sku = raw.toUpperCase();
  if (raw && raw !== sku) {
    params.set('sku', sku);
    const path = location.pathname.replace(/\/demo\/datasheet\.html$/, '/datasheet');
    history.replaceState(null, '', `${path}?${params}`);
  }
  document.title = sku || 'Ficha técnica';

  const status = document.createElement('p');
  status.textContent = sku ? 'Generando ficha técnica…' : 'Falta el SKU.';
  status.style.margin = '0';
  status.style.padding = 'var(--arq-space-padding-xl)';
  status.style.color = 'var(--arq-color-text-primary)';
  document.body.append(status);
  if (!sku) return;

  try {
    const pdf = await readyPdf(sku);
    const blob = await pdfBlob(pdf);
    // Hasta 767 px (el corte Mobile del sitio) el visor del navegador no
    // desplaza un PDF metido en un iframe. Las hojas se dibujan una debajo
    // de la otra y se recorren con el dedo. En Desktop queda el visor.
    if (window.matchMedia('(max-width: 767px)').matches) await showDatasheetPages(blob, sku);
    else showDatasheetFrame(blob, sku);
    status.remove();
  } catch (error) {
    console.error('[arq] ficha técnica:', error);
    status.textContent = 'No se pudo generar la ficha técnica. Probá de nuevo.';
  }
}

function showDatasheetFrame(blob, sku) {
  const frame = document.createElement('iframe');
  frame.title = `Ficha técnica ${sku}`;
  frame.src = URL.createObjectURL(blob);
  frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:1000;background:var(--arq-color-surface-default)';
  document.body.append(frame);
}

// Hojas apiladas dentro de un recuadro que sí se desplaza (el del sitio, no
// el visor del PDF). Cubre el chrome de Webflow, igual que el iframe. Arriba,
// una barra oscura con descargar y compartir: el visor, que tenía esa barra,
// acá no está.
async function showDatasheetPages(blob, sku) {
  const pdfjs = await import(/* @vite-ignore */ config.pdf.pdfjsUrl);
  pdfjs.GlobalWorkerOptions.workerSrc = config.pdf.pdfjsWorkerUrl;
  const pdf = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
  const layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;background:var(--arq-color-surface-subtle)';
  const scroller = document.createElement('div');
  scroller.style.cssText = 'flex:1 1 auto;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch';
  const pages = document.createElement('div');
  pages.style.cssText = 'display:flex;flex-direction:column;gap:var(--arq-space-gap-md);padding:var(--arq-space-padding-md);box-sizing:border-box';
  scroller.append(pages);
  layer.append(viewerBar(blob, sku), scroller);
  document.body.append(layer);
  const pixelRatio = window.devicePixelRatio || 1;
  const width = pages.clientWidth;
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width * pixelRatio);
    canvas.height = Math.floor(viewport.height * pixelRatio);
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = 'auto';
    canvas.style.background = 'var(--arq-color-surface-default)';
    const transform = pixelRatio === 1 ? undefined : [pixelRatio, 0, 0, pixelRatio, 0, 0];
    await page.render({ canvasContext: canvas.getContext('2d'), viewport, transform }).promise;
    pages.append(canvas);
  }
}

function viewerBar(blob, sku) {
  const bar = document.createElement('div');
  bar.setAttribute('data-arq-theme', 'dark');
  bar.style.cssText = 'position:relative;flex:none;display:flex;justify-content:flex-end;align-items:center;gap:var(--arq-space-gap-xs);padding:var(--arq-space-padding-sm);padding-top:calc(var(--arq-space-padding-sm) + env(safe-area-inset-top));background:var(--arq-color-surface-default)';
  const download = iconButton('download', 'Descargar');
  download.addEventListener('click', () => saveDatasheet(blob, sku));
  const share = iconButton('share', 'Compartir');
  const menu = shareMenu();
  share.addEventListener('click', (event) => {
    event.stopPropagation();
    menu.style.display = menu.style.display === 'none' ? 'flex' : 'none';
  });
  document.addEventListener('click', () => {
    menu.style.display = 'none';
  });
  bar.append(download, share, menu);
  return bar;
}

function iconButton(name, label) {
  const button = document.createElement('arq-icon-button');
  button.setAttribute('icon', name);
  button.textContent = label;
  return button;
}

function shareMenu() {
  const menu = document.createElement('div');
  menu.setAttribute('data-arq-theme', 'light');
  menu.style.cssText = 'position:absolute;top:100%;right:var(--arq-space-padding-sm);z-index:1;display:none;flex-direction:column;background:var(--arq-color-surface-default);border:var(--arq-border-default) solid var(--arq-color-border-subtle)';
  const copy = menuItem('Copiar enlace');
  copy.addEventListener('click', () => copyLink(copy));
  const whatsapp = menuItem('Compartir en WhatsApp');
  whatsapp.addEventListener('click', () => {
    const text = encodeURIComponent(location.href);
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener');
  });
  menu.append(copy, whatsapp);
  return menu;
}

function menuItem(label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.style.margin = '0';
  button.style.border = '0';
  button.style.background = 'transparent';
  button.style.cursor = 'pointer';
  button.style.textAlign = 'left';
  button.style.padding = 'var(--arq-space-padding-sm) var(--arq-space-padding-md)';
  button.style.color = 'var(--arq-color-text-primary)';
  button.style.fontFamily = 'var(--arq-font-family-sans)';
  button.style.fontWeight = 'var(--arq-font-weight-regular)';
  button.style.fontSize = 'var(--arq-type-body-sm-size)';
  button.style.lineHeight = 'var(--arq-type-body-sm-leading)';
  button.style.letterSpacing = 'var(--arq-font-tracking-normal)';
  return button;
}

async function copyLink(button) {
  const url = location.href;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const input = document.createElement('textarea');
    input.value = url;
    document.body.append(input);
    input.select();
    document.execCommand('copy');
    input.remove();
  }
  button.textContent = 'Enlace copiado';
}

// En iPhone el atributo download no guarda un blob: abre la hoja para
// compartirlo y desde ahí se guarda en Archivos. En el resto, se descarga.
function saveDatasheet(blob, sku) {
  const name = fileName(sku);
  const file = new File([blob], name, { type: 'application/pdf' });
  const iphone = /iP(hone|ad|od)/.test(navigator.userAgent);
  if (iphone && navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file] }).catch((error) => {
      if (error?.name !== 'AbortError') saveWithLink(blob, name);
    });
    return;
  }
  saveWithLink(blob, name);
}

function saveWithLink(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
}
