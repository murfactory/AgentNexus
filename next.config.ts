import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const nextConfig: NextConfig = {
  output: 'standalone',
  // Keep native/large packages out of the bundle — loaded at runtime
  // from node_modules.
  serverExternalPackages: [
    'puppeteer',
    'puppeteer-core',
    'mssql',
    'mermaid',
  ],
  // Bundle the RSM Ebner Stolz logo asset into every projektplaner API
  // route — pptx-builder reads it at runtime via fs.readFileSync to embed
  // the official wordmark on the cover slide. Without this, the standalone
  // build leaves the PNG behind in the source tree and fs.readFileSync
  // throws ENOENT in production.
  outputFileTracingIncludes: {
    '/api/projektplaner/**': [
      './features/projektplaner/lib/export/assets/**',
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '1gb',
    },
    proxyClientMaxBodySize: '1gb', // Route Handler body size limit
  },
  async redirects() {
    return [
      {
        source: '/:locale(de|en)/knowledge/customer/:slug',
        destination: '/:locale/knowledge/customers/:slug',
        permanent: true,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
