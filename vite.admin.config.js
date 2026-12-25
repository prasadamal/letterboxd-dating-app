// The admin page on its own, for https://ariyoo.app/twotickets-admin/ (`npm run build:admin` → dist-admin/, copied into
// apps/corporate-web/twotickets-admin of the ariyoo-clone repo). A Supabase function can't serve web pages.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const PROJECT = 'https://kounpkxjjkuoabbofgay.supabase.co'

export default defineConfig({
  root: 'admin',
  base: '/twotickets-admin/',
  publicDir: false,
  plugins: [react()],
  define: { 'import.meta.env.VITE_ADMIN_API': JSON.stringify(`${PROJECT}/functions/v1/api/v1`) },
  build: { outDir: '../dist-admin', emptyOutDir: true, modulePreload: { polyfill: false } }
})
