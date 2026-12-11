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
    const url = URL.createObjectURL(await pdfBlob(pdf));
    const frame = document.createElement('iframe');
    frame.title = `Ficha técnica ${sku}`;
    frame.src = url;
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:1000;background:var(--arq-color-surface-default)';
    status.remove();
    document.body.append(frame);
  } catch (error) {
    console.error('[arq] ficha técnica:', error);
    status.textContent = 'No se pudo generar la ficha técnica. Probá de nuevo.';
  }
}
