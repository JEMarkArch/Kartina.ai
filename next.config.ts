import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
    optimizePackageImports: [
      "lucide-react",
      "@tanstack/react-query",
      "date-fns",
      "highcharts",
      "react-grid-layout",
      "react-markdown",
      "remark-gfm",
      "xlsx",
      "papaparse",
      "zod",
      "nanoid",
      "sonner",
      "cmdk",
      "class-variance-authority",
      "clsx",
      "zustand",
      "pgsql-ast-parser",
      "@supabase/ssr",
      "@supabase/supabase-js",
    ],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
