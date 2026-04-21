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
  ],
  experimental: {
    serverActions: {
      bodySizeLimit: '1gb',
    },
    proxyClientMaxBodySize: '1gb', // Route Handler body size limit
  },
};

export default withNextIntl(nextConfig);
