import type { MetadataRoute } from 'next';

// iPhone only allows notifications from apps added to the Home Screen, which needs `standalone`.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Skandia Intelligence',
    short_name: 'Skandia',
    lang: 'es-CO',
    start_url: '/',
    display: 'standalone',
    background_color: '#020617',
    theme_color: '#020617',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
