import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Reuse recently visited pages, including dynamic routes in development.
  experimental: { staleTimes: { dynamic: 30, static: 30 } },
};

export default nextConfig;

