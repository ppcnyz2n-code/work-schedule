import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const DEV_PORT = 5173

// Content-Security-Policy, injected as a <meta> tag so it also applies when
// Electron loads dist/index.html over file:// (no response headers there).
// Dev needs inline scripts (React Fast Refresh preamble) and the HMR websocket.
function cspPlugin() {
  const common = [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ]
  return {
    name: 'planner-csp',
    transformIndexHtml(_html, ctx) {
      const policy = ctx.server
        ? [
            ...common,
            "script-src 'self' 'unsafe-inline'",
            `connect-src 'self' ws://localhost:${DEV_PORT} http://localhost:${DEV_PORT}`,
          ]
        : [...common, "script-src 'self'", "connect-src 'self'"]
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: policy.join('; ') },
          injectTo: 'head-prepend',
        },
      ]
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  server: {
    port: DEV_PORT,
    strictPort: true,
  },
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), cspPlugin()],
})
