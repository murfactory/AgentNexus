import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const nextConfig: NextConfig = {
  output: 'standalone',
  experimental: {
    serverActions: {
      bodySizeLimit: '1gb',
    },
    proxyClientMaxBodySize: '1gb', // Route Handler body size limit
  },
};

export default withNextIntl(nextConfig);
