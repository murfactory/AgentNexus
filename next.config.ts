import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const nextConfig: NextConfig = {
  output: 'standalone',
  // Keep these native/large packages out of the bundle — loaded at runtime
  // from node_modules. Critical for @sparticuz/chromium which ships a
  // binary tarball that must not be traversed by webpack.
  serverExternalPackages: [
    '@sparticuz/chromium',
    'puppeteer',
    'puppeteer-core',
    'mssql',
    'mermaid',
  ],
  // Force specific files into the standalone output that aren't statically
  // imported. Required for render-png which reads mermaid.min.js at runtime —
  // webpack rewrites require.resolve into a module-id (number), so we build
  // the path ourselves from process.cwd() + node_modules, which means the
  // file has to actually be there.
  outputFileTracingIncludes: {
    '/api/diagram-generator/render-png': [
      './node_modules/mermaid/dist/mermaid.min.js',
      // @sparticuz/chromium ships a brotli-compressed chromium tarball +
      // font tarballs in bin/. It extracts them at runtime via __dirname —
      // so the whole package (bin/build/lib) must be physically present in
      // the standalone output.
      './node_modules/@sparticuz/chromium/**',
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '1gb',
    },
    proxyClientMaxBodySize: '1gb', // Route Handler body size limit
  },
};

export default withNextIntl(nextConfig);
