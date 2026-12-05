import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import { createAlertAdapter } from './server/alert-adapter.mjs'

export default defineConfig(({ mode }) => {
  function attach({ middlewares, httpServer }) {
    const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
    const scenario = JSON.parse(readFileSync(new URL('./public/demo/scenario.json', import.meta.url), 'utf8'))
    const adapter = createAlertAdapter({ env, scenario })
    middlewares.use(adapter.middleware)
    adapter.start()
    httpServer?.once('close', adapter.close)
  }
  return {
    plugins: [{
      name: 'carecircle-local-alerts',
      configureServer: attach,
      configurePreviewServer: attach,
    }],
  }
})
