// next.config.js
const { execSync } = require("child_process");
const pkg = require("./package.json");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-contained server build for Docker self-hosting (deploy/README.md).
  output: 'standalone',
  typescript: {
    ignoreBuildErrors: true,
  },

  images: {
    unoptimized: true,
  },

  transpilePackages: ['@mailzeno/core', '@mailzeno/client'],

  async redirects() {
    return [
      {
        source: "/f/:path*",
        has: [{ type: "host", value: "forms.mz" }],
        destination: "https://mailzeno.dev/f/:path*",
        permanent: true,
      },
      {
        source: "/f/:path*",
        has: [{ type: "host", value: "www.forms.mz" }],
        destination: "https://mailzeno.dev/f/:path*",
        permanent: true,
      },
      {
        source: "/docs",
        destination: "https://docs.mailzeno.dev",
        permanent: true,
      },
      {
        source: "/docs/:path*",
        destination: "https://docs.mailzeno.dev/:path*",
        permanent: true,
      },
    ];
  },

  // api proxy
  async rewrites() {
    return [
      {
        source: "/v1/:path*",
        destination: "/api/v1/:path*",
      },
    ];
  },

  env: {
    // The managed backend injects AMPLIFY_BACKEND_URL and
    // AMPLIFY_BACKEND_PUBLISHABLE_KEY at build time. Inline them under
    // NEXT_PUBLIC_ names so the browser auth client can reach the
    // authentication service; empty on self-hosted builds, where the
    // in-process handler serves auth instead.
    NEXT_PUBLIC_AMPLIFY_BACKEND_URL:
      process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_URL ||
      process.env.AMPLIFY_BACKEND_URL ||
      "",
    NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY ||
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ||
      "",
    APP_NAME: pkg.name,
    APP_VERSION: pkg.version,
    APP_COMMIT: (() => {
      try {
        return execSync("git rev-parse --short HEAD").toString().trim();
      } catch {
        return "unknown";
      }
    })(),
    APP_BUILD_DATE: new Date().toISOString(),
  },
};

module.exports = nextConfig;