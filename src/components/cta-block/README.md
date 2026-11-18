# cta-block · `<arq-cta-block>`

Bloque de cierre de página, con fondo `color/surface/subtle` a sangre. Último bloque antes del footer; uno por página. Type=Button deriva a una acción (Contacto, Comparativa); Type=Newsletter lleva un email + button (Home).

- Figma: [1265-4464](https://www.figma.com/design/djAb2r3otXYOjEJjHiuKnF/Macroled-ARQ?node-id=1265-4464) · ficha `doc/cta-block` (`1455:7747`)

```html
<arq-cta-block>
  <h2 slot="title">¿Necesitás ayuda para elegir?</h2>
  <span slot="description">Nuestro equipo técnico te asesora.</span>
  <arq-button slot="action" show-icon icon="arrow-right" href="/arq/contacto">Hablar con un asesor</arq-button>
</arq-cta-block>

<arq-cta-block type="newsletter">
  <h2 slot="title">Novedades para estudios</h2>
  <span slot="description">Lanzamientos y fichas técnicas, una vez por mes.</span>
  <arq-input slot="email" name="email" input-type="email" placeholder="Tu email profesional" autocomplete="email" required>Email</arq-input>
  <arq-button slot="action">Suscribirme</arq-button>
</arq-cta-block>
```

## Props y slots

| Figma | Atributo / slot | Prop JS | Valores · por defecto |
| --- | --- | --- | --- |
| Type | `type` | `type` | `button` · `newsletter` (def. `button`) |
| Title | slot `title` | — | un `<h2>` con el título |
| Description | slot `description` | — | texto, una línea con el beneficio. Sin contenido, no se muestra |
| (button expuesto) | slot `action` | — | un `<arq-button>`: Filled por defecto; Outline si la acción es secundaria |
| (input expuesto) | slot `email` | — | solo Newsletter: un `<arq-input input-type="email" required>` sin `show-label` (el label queda para lectores de pantalla) |
| Breakpoint | — | — | media query: hasta 767 px es Mobile |

- **El `<h2>` va en el HTML de la página** (`<h2 slot="title">`), no dentro del Shadow DOM. El componente le da `role/heading-2` y el color con `::slotted(h2)`.
- Aplica su propio `layout/gutter`: el fondo llega a los bordes y la página no le suma margen lateral.

## Newsletter

- Al tocar el button o con Enter en el email, el componente corre la validación nativa del `arq-input` (`required` + `input-type="email"`). Si no pasa, muestra el mensaje del navegador, deja el foco en el campo y no envía.
- Si pasa, el botón queda en State=Loading («Enviando…») y no se puede mandar de nuevo hasta que termine. El `POST` es JSON a `config.n8n.newsletterUrl` (`VITE_N8N_NEWSLETTER_URL`):

```json
{ "email": "cliente@ejemplo.com", "intereses": ["arquitectura"], "acepta_newsletter": true }
```

  `intereses` va siempre `["arquitectura"]`: esta página no tiene selector. Enviar el email es el consentimiento (`acepta_newsletter: true`). La Service Key de HubSpot no está en el sitio; el webhook (`n8n/newsletter-arq.json`) crea o actualiza el contacto y después lo suscribe al Newsletter Macroled.
- Emite **`arq:submit`** con `{ email }` al empezar el envío. El resultado es un `form-message`: éxito «Gracias, ya estás suscripto» (y se vacía el campo), error «No pudimos suscribirte. Probá de nuevo en unos minutos.» o, si ese email ya se había dado de baja, «Este email se dio de baja del newsletter. Para volver a recibirlo hace falta confirmarlo de nuevo.» En el error el email queda. Sin URL, en `npm run dev` el envío se simula y en el build es un error.

```js
document.addEventListener('arq:submit', (event) => {
  if (event.target.localName === 'arq-cta-block') console.log(event.detail.email);
});
```

## Layout

| | Desktop | Mobile |
| --- | --- | --- |
| Armado | texto a la izquierda, acción a la derecha, centrados | todo apilado a `space/gap/xl` |
| Bajada | hasta `layout/measure-wide` | ancho completo |
| Email | `layout/measure` de ancho, a `space/gap/md` del button | ancho completo, a `space/gap/xl` del button |
| Button | ancho de su texto | ancho completo |
| Padding | `space/section/md` arriba y abajo, `layout/gutter` a los lados | ídem (valores Mobile) |

## Tokens

| Parte | Token |
| --- | --- |
| Fondo | `color/surface/subtle` |
| Título | `color/text/primary` · `role/heading-2` |
| Bajada | `color/text/secondary` · `role/body-lg` |
| Gap título–bajada | `space/gap/sm-md` |
| Gap texto–acción | `space/gap/xl` |
| Gap email–button (Desktop) | `space/gap/md` |

## Pendientes

- `TODO` (n8n): la URL de producción ya está en `VITE_N8N_NEWSLETTER_URL` y la de prueba en `.env.development.local`. Falta confirmar que el workflow haga el upsert y la suscripción (credencial HubSpot App Token; la Service Key no entra al repo). El workflow de referencia es `n8n/newsletter-arq.json`.
- `TODO` (diseño): en el set el email mide 380 fijos y no hay token; se usa `layout/measure` (400).
