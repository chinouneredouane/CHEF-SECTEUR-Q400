/** Static export for GitHub Pages (no server needed). */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '/CHEF-SECTEUR-Q400';
export default {
  output: 'export',
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  env: { NEXT_PUBLIC_BASE_PATH: basePath, NEXT_PUBLIC_BUILD: new Date().toISOString() },
  // pdf.js optionally requires node-canvas; it is never used in the browser
  webpack: config => { config.resolve.alias.canvas = false; return config; }
};
