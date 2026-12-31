import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // Reject a misplaced privileged key before Vite can include it in a bundle.
  const env = loadEnv(mode, '.', 'VITE_SUPABASE_')
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (key && !key.startsWith('sb_publishable_')) {
    throw new Error('Tracepoint requires the sb_publishable_ key from Supabase API Keys.')
  }
  return {
    plugins: [react()],
    server: { host: '127.0.0.1', port: 5173, strictPort: true },
    build: {
      rollupOptions: {
        output: { manualChunks: { supabase: ['@supabase/supabase-js'], map: ['leaflet'] } },
      },
    },
  }
})
