import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Don't externalize pdfjs-dist - let it bundle with polyfills
  // serverExternalPackages: ["pdfjs-dist"],
  
  // Webpack config for production builds (used by Vercel)
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Don't externalize pdfjs-dist - bundle it with polyfills
      // Only externalize pdf-parse if needed
      config.externals = config.externals || [];
      if (typeof config.externals === "function") {
        const originalExternals = config.externals;
        config.externals = [
          (context: any, request: string, callback: any) => {
            // Only externalize pdf-parse, not pdfjs-dist
            if (request === "pdf-parse") {
              return callback(null, "commonjs " + request);
            }
            return originalExternals(context, request, callback);
          },
        ];
      } else if (Array.isArray(config.externals)) {
        // Only add pdf-parse if needed
        // config.externals.push("pdf-parse");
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
