// distDir and tsconfigPath come from the environment so a scratch dashboard can run
// from this folder without sharing the live server's build folder (MISTAKES.md row 37).
// Unset, both are Next's defaults: `.next` and `tsconfig.json`. Only
// scripts/scratch-dev.mjs sets them; see docs/SCRATCH-DASHBOARD.md.

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: true },
  devIndicators: false,
  distDir: process.env.ARMY_DIST_DIR || '.next',
  ...(process.env.ARMY_TSCONFIG ? { typescript: { tsconfigPath: process.env.ARMY_TSCONFIG } } : {}),
}

export default nextConfig
