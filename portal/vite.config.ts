import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const basePath = process.env.VITE_BASE_PATH || '/taskdock/'

function escapeHtmlAttr(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeHtmlText(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function safeHttpUrl(value: unknown): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : ''
  } catch {
    return ''
  }
}

function safeHexColor(value: unknown, fallback = '#2563EB'): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  return /^#[0-9A-Fa-f]{6}$/.test(trimmed) ? trimmed : fallback
}

function pickLocalized(raw: unknown, locale: string): string {
  if (typeof raw === 'string') return raw.trim()
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>
    const primary = obj[locale]
    if (typeof primary === 'string' && primary.trim()) return primary.trim()
    for (const key of ['zh-CN', 'en']) {
      const candidate = obj[key]
      if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
    }
  }
  return ''
}

function loadProjectMeta() {
  const fallback = {
    lang: 'zh-CN',
    name: 'TaskDock',
    description: 'Zero-server, AI-native open-source community task workbench.',
    accent: '#2563EB',
    siteUrl: '',
    imageUrl: '',
    logoUrl: '',
  }

  const dataPath = path.resolve(__dirname, 'public', 'data', 'community-data.json')
  if (!fs.existsSync(dataPath)) return fallback

  try {
    const parsed = JSON.parse(fs.readFileSync(dataPath, 'utf8'))
    const project = parsed?.project
    if (!project || typeof project !== 'object') return fallback

    const lang = project.locale === 'en' ? 'en' : 'zh-CN'
    const name = String(project.name || '').trim() || fallback.name
    const description =
      pickLocalized(project.tagline, lang) ||
      (lang === 'zh-CN' ? `${name} — 开源社区协作工作台` : `${name} — Open-source community workbench`)
    const accent = safeHexColor(project.accentColor, fallback.accent)
    const primaryRepo = String(project.primaryRepo || project.repos?.[0] || '').trim()
    const repoParts = primaryRepo.split('/')
    const owner = repoParts.length === 2 ? repoParts[0] : ''
    let normBase = String(project.basePath || basePath || '/').trim()
    if (!normBase.startsWith('/')) normBase = `/${normBase}`
    if (!normBase.endsWith('/')) normBase = `${normBase}/`

    const siteUrl = owner ? `https://${owner.toLowerCase()}.github.io${normBase}` : ''
    const logoUrl = safeHttpUrl(project.logo)
    const imageUrl = logoUrl || (owner ? `https://github.com/${encodeURIComponent(owner)}.png?size=256` : '')

    return { lang, name, description, accent, siteUrl, imageUrl, logoUrl }
  } catch {
    return fallback
  }
}

function taskdockSeoMetaPlugin(): Plugin {
  return {
    name: 'taskdock-seo-meta',
    transformIndexHtml(html) {
      const meta = loadProjectMeta()
      const svgIcon = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='${encodeURIComponent(meta.accent)}'/%3E%3Cpath d='M9 11.5h14M9 16h9.5M9 20.5h14' stroke='%23fff' stroke-width='2.4' stroke-linecap='round'/%3E%3Ccircle cx='22.5' cy='16' r='1.8' fill='%23fff' fill-opacity='0.72'/%3E%3C/svg%3E`

      const iconTag = meta.logoUrl
        ? `<link rel="icon" href="${escapeHtmlAttr(meta.logoUrl)}" />`
        : `<link rel="icon" type="image/svg+xml" href="${svgIcon}" />`

      const headMetaLines = [
        `<meta name="description" content="${escapeHtmlAttr(meta.description)}" />`,
        `<meta name="theme-color" content="${escapeHtmlAttr(meta.accent)}" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:site_name" content="${escapeHtmlAttr(meta.name)}" />`,
        `<meta property="og:title" content="${escapeHtmlAttr(meta.name)}" />`,
        `<meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`,
        meta.siteUrl ? `<meta property="og:url" content="${escapeHtmlAttr(meta.siteUrl)}" />` : '',
        meta.imageUrl ? `<meta property="og:image" content="${escapeHtmlAttr(meta.imageUrl)}" />` : '',
        `<meta name="twitter:card" content="summary" />`,
        `<meta name="twitter:title" content="${escapeHtmlAttr(meta.name)}" />`,
        `<meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`,
        meta.imageUrl ? `<meta name="twitter:image" content="${escapeHtmlAttr(meta.imageUrl)}" />` : '',
        iconTag,
        `<title>${escapeHtmlText(meta.name)}</title>`,
      ].filter(Boolean)

      const noscriptHtml = `<noscript><main style="max-width:720px;margin:2rem auto;padding:0 1rem;font-family:system-ui,sans-serif"><h1>${escapeHtmlText(meta.name)}</h1><p>${escapeHtmlText(meta.description)}</p></main></noscript>`

      return html
        .replace(/<html\s+lang="[^"]*">/, `<html lang="${escapeHtmlAttr(meta.lang)}">`)
        .replace('<!-- TASKDOCK_META -->', headMetaLines.join('\n    '))
        .replace('<!-- TASKDOCK_NOSCRIPT -->', noscriptHtml)
    },
  }
}

export default defineConfig({
  base: basePath,
  plugins: [react(), tailwindcss(), taskdockSeoMetaPlugin()],
})
