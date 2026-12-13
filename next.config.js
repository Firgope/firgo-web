/** @type {import('next').NextConfig} */
// La web se exporta como paginas fijas (carpeta out/) que sirve Cloudflare
// (ver cloudflare/web/). Las fotos vienen del worker de fotos, sin el
// optimizador de imagenes de Next.
const nextConfig = {
  output: 'export',
  images: { unoptimized: true },
};

module.exports = nextConfig;
