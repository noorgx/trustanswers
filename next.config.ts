import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Every app page reads the session per request, so component caching is off (ADR 0005).
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  // Policy packs and the sample questionnaire are read at runtime by the onboarding actions.
  outputFileTracingIncludes: { "/onboarding": ["./corpus/**/*"], "/app/knowledge": ["./corpus/**/*"] },
  serverExternalPackages: ["pg-boss"],
  agentRules: false,
  devIndicators: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
