import type { NextConfig } from "next";

// Unhashed files under /public: cached for 1 year on Vercel's global Edge CDN (auto-purged on every
// deploy) and 24h in the browser with 7-day stale-while-revalidate so updates propagate cleanly.
const EDGE_CACHED_ASSET_HEADERS = [
  {
    key: "Cache-Control",
    value: "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800",
  },
];

const REPORT_ONLY_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://maps.googleapis.com https://va.vercel-scripts.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://maps.googleapis.com https://maps.gstatic.com https://server.arcgisonline.com https://services.arcgisonline.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "media-src 'self' blob:",
  "connect-src 'self' https://maps.googleapis.com https://server.arcgisonline.com https://services.arcgisonline.com https://vitals.vercel-insights.com https://va.vercel-scripts.com",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  compress: true,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          { key: "Content-Security-Policy-Report-Only", value: REPORT_ONLY_CSP },
        ],
      },
      {
        source: "/game/:path*",
        headers: EDGE_CACHED_ASSET_HEADERS,
      },
      {
        source: "/audio/:path*",
        headers: EDGE_CACHED_ASSET_HEADERS,
      },
      {
        source: "/drop/:path*",
        headers: EDGE_CACHED_ASSET_HEADERS,
      },
      {
        source: "/icons/:path*",
        headers: EDGE_CACHED_ASSET_HEADERS,
      },
      {
        source: "/og-image.png",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
