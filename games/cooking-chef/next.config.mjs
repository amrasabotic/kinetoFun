/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  output: 'export',
  trailingSlash: true,
  // No COEP/COOP: the game uses no SharedArrayBuffer, so cross-origin isolation buys nothing.
  basePath: '/games/cooking-chef/out',
  assetPrefix: '/games/cooking-chef/out',
};

export default nextConfig;
