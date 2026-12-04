# Embeddable `<taskdock-board>` Web Component (`@taskdock/board`)

`<taskdock-board>` is a **zero-runtime-dependency Shadow DOM Web Component** (~10.4 KB gzip) that turns any `community-data.json` (schema v1) into a live, interactive, bilingual task board inside your existing website or documentation portal—without React, Tailwind, or CSS conflicts.

## Quick Start (1-Line HTML Embed)

```html
<script type="module" src="https://kajimi16.github.io/taskdock/embed/taskdock-board.js"></script>

<taskdock-board
  src="https://raw.githubusercontent.com/<owner>/<repo>/taskdock-data/data/community-data.json"
  locale="auto"
  theme="auto"
  status="available"
></taskdock-board>
```

Prefer a classic `<script>` tag instead of ESM? Use the IIFE bundle:

```html
<script defer src="https://kajimi16.github.io/taskdock/embed/taskdock-board.iife.js"></script>
```

> **CORS Note**: `GitHub Pages`, `raw.githubusercontent.com`, and `jsDelivr` send `Access-Control-Allow-Origin: *` and work directly with `<taskdock-board src="...">`. GitHub Actions **Artifact** download URLs require authentication and cannot be fetched anonymously by browsers—use `output: branch` (`taskdock-data`) in `reusable-snapshot.yml`, or copy the artifact into your site's `public/data/community-data.json` during your site build.

---

## Framework Recipes

### VitePress
In any Markdown page (`.md`), load the script client-side and place the tag directly:

```html
<script setup>
import { onMounted } from 'vue'
onMounted(() => {
  if (!customElements.get('taskdock-board')) {
    const s = document.createElement('script')
    s.type = 'module'
    s.src = 'https://kajimi16.github.io/taskdock/embed/taskdock-board.js'
    document.head.appendChild(s)
  }
})
</script>

<ClientOnly>
  <taskdock-board
    src="https://raw.githubusercontent.com/org/repo/taskdock-data/data/community-data.json"
    theme="auto"
    locale="auto"
  />
</ClientOnly>
```

VitePress toggles `<html class="dark">` automatically—`<taskdock-board theme="auto">` observes `document.documentElement` class & `data-theme` mutations and syncs instantly!

### Docusaurus
Add the script in `docusaurus.config.js` (`scripts: [{ src: 'https://kajimi16.github.io/taskdock/embed/taskdock-board.js', type: 'module' }]`) and render `<taskdock-board src="..." theme="auto" />` in MDX. Docusaurus toggles `<html data-theme="dark">`, which `<taskdock-board theme="auto">` also syncs automatically.

### Astro / Hugo / Plain Static HTML
Drop the `<script type="module" ...>` and `<taskdock-board ...>` tags directly into your template or Markdown page.

---

## Attributes Reference

| Attribute | Values | Default | Description |
|---|---|---|---|
| `src` | URL or relative path | `""` | Path/URL to `community-data.json` (schema v1) |
| `locale` | `auto` \| `zh-CN` \| `en` | `auto` | Falls back to `snapshot.project.locale`, then `navigator.language` |
| `theme` | `auto` \| `light` \| `dark` | `auto` | Syncs with `data-theme`, `html.dark`, and `prefers-color-scheme` |
| `status` | `all` \| `available` \| `claimed` \| `blocked` \| `done` | `all` | Initial status filter tab |
| `track` | `<track-key>` \| `all` | `all` | Initial track filter |
| `good-first` | boolean (`good-first` / `good-first="true"`) | `false` | Filter to beginner-friendly tasks initially |
| `density` | `card` \| `compact` | `card` | Grid cards or compact list rows |
| `limit` | positive integer | `0` (all) | Cap initially visible tasks with a "Show all" button |
| `hide-header` | boolean | `false` | Hide the built-in title header when your page provides its own heading |

---

## CSS Custom Properties & Shadow Parts

Override theme tokens directly from your host stylesheet:

```css
taskdock-board {
  --td-accent: #059669;
  --td-radius: 12px;
  --td-font-sans: "Inter", system-ui, sans-serif;
  --td-font-mono: "JetBrains Mono", ui-monospace, monospace;
}
```

Available variables:
- `--td-accent` (defaults to `snapshot.project.accentColor`, validated as `#RRGGBB`)
- `--td-bg`, `--td-surface`, `--td-surface-sub`
- `--td-fg`, `--td-fg-secondary`, `--td-fg-muted`
- `--td-border`, `--td-border-strong`, `--td-radius`
- `--td-font-sans`, `--td-font-mono`

Exposed Shadow DOM parts for fine-grained styling: `::part(container)`, `::part(header)`, `::part(toolbar)`, `::part(card)`, `::part(drawer)`.

---

## JavaScript API & Events

```js
const board = document.querySelector('taskdock-board')

// Pass pre-fetched community-data.json directly (skips network fetch)
board.data = snapshotJson

// Programmatically open a specific issue's drawer
board.openTask(12)

// Re-fetch `src`
await board.reload()

// Listen to composed custom events
board.addEventListener('taskdock:load', (e) => console.log('Loaded tasks:', e.detail.count))
board.addEventListener('taskdock:select', (e) => console.log('Opened:', e.detail.task.number))
board.addEventListener('taskdock:copy', (e) => console.log('Copied:', e.detail.kind))
board.addEventListener('taskdock:error', (e) => console.error('Load error:', e.detail.message))
```

---

## Security & Bundle Guarantees

- **Zero `innerHTML`**: Every untrusted field (`title`, `summary`, `goal`, `entries`, `checklist`, `milestone`) is rendered exclusively via `document.createTextNode` / `textContent`.
- **Strict URL & Color Sanitization**: External links (`url`, `commentUrl`, `avatarUrl`) are strictly validated to `http:` / `https:` (blocking `javascript:`, `data:`, `vbscript:`); `project.accentColor` is validated against `^#[0-9A-Fa-f]{6}$`.
- **Hard Size Budget**: Built with `esbuild` and enforced in CI to remain **<= 12 KB gzip** with **0 runtime dependencies**.

### Local Build & Test

```sh
node board/build.mjs
node --test board/tests/board.test.mjs
```
