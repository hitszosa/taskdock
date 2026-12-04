#!/usr/bin/env node
/**
 * Zero-config bundler for @taskdock/board (<taskdock-board> Web Component).
 * Uses esbuild + tsc from board/node_modules or falls back to ../portal/node_modules.
 */

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import process from 'node:process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const distDir = path.join(__dirname, 'dist')
const MAX_GZIP_BYTES = 12 * 1024 // 12 KB hard budget

function resolveModule(pkgName) {
  const roots = [__dirname, path.join(repoRoot, 'portal')]
  for (const base of roots) {
    try {
      const req = createRequire(path.join(base, 'package.json'))
      return req.resolve(pkgName)
    } catch {
      // try next root
    }
  }
  throw new Error(`Could not resolve "${pkgName}". Run "npm ci" in board/ or portal/.`)
}

function runTsc() {
  const tscEntry = resolveModule('typescript/bin/tsc')
  execFileSync(process.execPath, [tscEntry, '-p', path.join(__dirname, 'tsconfig.json')], {
    cwd: __dirname,
    stdio: 'inherit',
  })
}

async function main() {
  const args = process.argv.slice(2)
  const typecheckOnly = args.includes('--typecheck')
  const copyIdx = args.indexOf('--copy-to')
  const copyTarget = copyIdx !== -1 ? args[copyIdx + 1] : ''

  fs.mkdirSync(distDir, { recursive: true })
  runTsc()
  if (typecheckOnly) {
    console.log('board typecheck OK')
    return
  }

  const esbuildPath = resolveModule('esbuild')
  const req = createRequire(import.meta.url)
  const esbuild = req(esbuildPath)

  const entryPoint = path.join(__dirname, 'src', 'taskdock-board.ts')
  const esmOut = path.join(distDir, 'taskdock-board.js')
  const iifeOut = path.join(distDir, 'taskdock-board.iife.js')

  const cssMinifyPlugin = {
    name: 'minify-board-css',
    setup(build) {
      build.onLoad({ filter: /styles\.ts$/ }, async (args) => {
        const src = fs.readFileSync(args.path, 'utf8')
        const m = src.match(/export const BOARD_STYLES = `([\s\S]*)`/)
        if (!m) return { contents: src, loader: 'ts' }
        const minCss = m[1]
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/\s+/g, ' ')
          .replace(/\s*([{}:;,>])\s*/g, '$1')
          .replace(/;}/g, '}')
          .trim()
        return {
          contents: `export const BOARD_STYLES = ${JSON.stringify(minCss)};\n`,
          loader: 'ts',
        }
      })
    },
  }

  await esbuild.build({
    entryPoints: [entryPoint],
    bundle: true,
    minify: true,
    format: 'esm',
    target: ['es2020'],
    outfile: esmOut,
    legalComments: 'none',
    plugins: [cssMinifyPlugin],
  })

  await esbuild.build({
    entryPoints: [entryPoint],
    bundle: true,
    minify: true,
    format: 'iife',
    globalName: 'TaskDockBoard',
    target: ['es2020'],
    outfile: iifeOut,
    legalComments: 'none',
    plugins: [cssMinifyPlugin],
  })

  const esmBuf = fs.readFileSync(esmOut)
  const esmGz = zlib.gzipSync(esmBuf, { level: 9 })
  const iifeBuf = fs.readFileSync(iifeOut)
  const iifeGz = zlib.gzipSync(iifeBuf, { level: 9 })

  console.log(
    `board build OK:\n` +
      `  dist/taskdock-board.js       ${esmBuf.length} B (${(esmBuf.length / 1024).toFixed(2)} KB) | gzip ${esmGz.length} B (${(esmGz.length / 1024).toFixed(2)} KB)\n` +
      `  dist/taskdock-board.iife.js  ${iifeBuf.length} B (${(iifeBuf.length / 1024).toFixed(2)} KB) | gzip ${iifeGz.length} B (${(iifeGz.length / 1024).toFixed(2)} KB)`,
  )

  if (esmGz.length > MAX_GZIP_BYTES) {
    throw new Error(
      `Bundle gzip size ${esmGz.length} B exceeds budget of ${MAX_GZIP_BYTES} B (12 KB).`,
    )
  }

  if (copyTarget) {
    const absTarget = path.resolve(copyTarget)
    fs.mkdirSync(absTarget, { recursive: true })
    fs.copyFileSync(esmOut, path.join(absTarget, 'taskdock-board.js'))
    fs.copyFileSync(iifeOut, path.join(absTarget, 'taskdock-board.iife.js'))
    console.log(`  copied embed bundles to ${absTarget}`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
