import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'logo-cosampa-preto.png', 'logo-cosampa-branco.png'],
      manifest: {
        name: 'Controle Veiculo Logistica · Grupo Cosampa',
        short_name: 'Controle Veículo',
        description: 'Logística Corporativa Grupo Cosampa: saídas, checklist e manutenção de veículos',
        lang: 'pt-BR',
        theme_color: '#000000',
        background_color: '#ecedf4',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { navigateFallback: '/index.html', globIgnores: ['**/exceljs*.js', '**/modelos/**'] },
    }),
  ],
});
