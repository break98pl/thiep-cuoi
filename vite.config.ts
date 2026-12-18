import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

function injectIos10Html(
  html: string,
  env: Record<string, string>,
  assetsDir?: string
): string {
  let out = html
    .split('__VITE_SUPABASE_URL__')
    .join(env.VITE_SUPABASE_URL || '')
    .split('__VITE_SUPABASE_ANON_KEY__')
    .join(env.VITE_SUPABASE_ANON_KEY || '')

  if (assetsDir && fs.existsSync(assetsDir)) {
    const files = fs.readdirSync(assetsDir)
    const marryMp3 = files.find(
      (f) => f.startsWith('121bda4b-5ed1-4dcb-bfc5-e84b35063796') && f.endsWith('.mp3')
    )
    if (marryMp3) {
      out = out
        .split('/src/assets/audio/121bda4b-5ed1-4dcb-bfc5-e84b35063796.mp3')
        .join(`/assets/${marryMp3}`)
    }
  }
  return out
}

function pagesAndIos10Plugin(env: Record<string, string>): Plugin {
  return {
    name: 'pages-and-ios10',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0]
        if (
          cleanUrl === '/music-ios10' ||
          cleanUrl === '/music-ios10/' ||
          cleanUrl === '/music-ios10/index.html' ||
          cleanUrl === '/music-ios10.html'
        ) {
          const srcHtmlPath = fileURLToPath(
            new URL('./public/music-ios10/index.html', import.meta.url)
          )
          if (fs.existsSync(srcHtmlPath)) {
            const raw = fs.readFileSync(srcHtmlPath, 'utf-8')
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            res.end(injectIos10Html(raw, env))
            return
          }
        }
        next()
      })
    },
    closeBundle() {
      const distDir = fileURLToPath(new URL('./dist', import.meta.url))
      const indexPath = path.join(distDir, 'index.html')
      const fallbackPath = path.join(distDir, '404.html')
      if (fs.existsSync(indexPath)) {
        fs.copyFileSync(indexPath, fallbackPath)
      }

      const ios10Path = path.join(distDir, 'music-ios10', 'index.html')
      const ios10FlatPath = path.join(distDir, 'music-ios10.html')
      if (fs.existsSync(ios10Path)) {
        const raw = fs.readFileSync(ios10Path, 'utf-8')
        const injected = injectIos10Html(raw, env, path.join(distDir, 'assets'))
        fs.writeFileSync(ios10Path, injected, 'utf-8')
        fs.writeFileSync(ios10FlatPath, injected, 'utf-8')
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    base: '/',
    plugins: [react(), pagesAndIos10Plugin(env)],
  }
})
