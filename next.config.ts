import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ReadFlow is frontend-only: `next build` emits a static site into `out/`
  // (deployed to Netlify as plain files). Cache Components and Partial
  // Prefetching are not supported with static exports, so they stay off.
  output: "export",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
