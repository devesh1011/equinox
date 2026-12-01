import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Equinox client ships TypeScript source.
  transpilePackages: ["@equinox/client"],
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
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
