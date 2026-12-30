import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Cineman',
    short_name: 'Cineman',
    description: 'Planning de séances de cinéma et pass UGC Illimité',
    start_url: '/',
    display: 'standalone',
    background_color: '#14181E',
    theme_color: '#14181E',
    orientation: 'portrait',
    icons: [
      {
        src: '/icon.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/apple-icon.png',
        sizes: '180x180',
        type: 'image/png',
        purpose: 'any',
      },
    ],
  };
}