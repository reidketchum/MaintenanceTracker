import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    // Remove the rollupOptions input configuration - this was causing the issue
    // Let Vite use the default entry point (index.html)
  },
});