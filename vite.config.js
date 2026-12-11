import {scaleTypography} from './scripts/lib/text-scale.mjs'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath } from 'node:url'
import { assertBuildEnvironment } from './scripts/lib/build-environment.mjs'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  let environment = 'development'
  if (command === 'build') {
    environment = assertBuildEnvironment({ mode, env: loadEnv(mode, process.cwd(), 'VITE_'), vercelEnv: process.env.VERCEL_ENV })
  } else if (process.env.VITE_SUPABASE_URL === 'https://auth-tests.supabase.co' || loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL === 'https://meuzkduxttjcuiynsnaa.supabase.co') {
    environment = 'uat'
  }
  // РБ-040: second HTML entry /robota/ (standalone Work application, same bundle and origin; no hosting change needed)
  const input = { main: fileURLToPath(new URL('./index.html', import.meta.url)), robota: fileURLToPath(new URL('./robota/index.html', import.meta.url)) }
  return { plugins: [react()], css: {postcss: {plugins: [scaleTypography()]}}, define: { __APP_ENVIRONMENT__: JSON.stringify(environment) }, build: { rollupOptions: { input } } }
})
