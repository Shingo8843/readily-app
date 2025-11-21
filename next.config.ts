import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Externalize pdf-parse to prevent bundling issues in serverless
  serverExternalPackages: ["pdf-parse"],
  
  // Webpack config for production builds (used by Vercel)
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Externalize pdf-parse completely for serverless
      config.externals = config.externals || [];
      if (typeof config.externals === "function") {
        const originalExternals = config.externals;
        config.externals = [
          (context: any, request: string, callback: any) => {
            if (request === "pdf-parse") {
              return callback(null, "commonjs " + request);
            }
            return originalExternals(context, request, callback);
          },
        ];
      } else if (Array.isArray(config.externals)) {
        config.externals.push("pdf-parse");
      } else {
        config.externals = [config.externals, "pdf-parse"];
      }
    }
    // Disable canvas (browser-only dependency) for serverless
    config.resolve.alias = {
      ...config.resolve.alias,
      canvas: false,
    };
    return config;
  },
  
  // Turbopack config for local development (Next.js 16 default)
  turbopack: {
    // Empty config to silence warning - webpack will be used for production
  },
};

export default nextConfig;
