/** @type {import('next').NextConfig} */
const nextConfig = {
  // CI sets STATIC_EXPORT=true for the free Cloudflare Pages slice. Local
  // development and the Docker images keep the normal Next.js server.
  output: process.env.STATIC_EXPORT === 'true' ? 'export' : undefined,
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:23001',
  },
}

module.exports = nextConfig
