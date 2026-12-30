import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import path from "path";

const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(process.env.E2E_TEST === "true" && process.env.E2E_COVERAGE !== "true" ? { distDir: ".next-e2e" } : {}),
  output: "standalone",
  images: {
    remotePatterns: [{ protocol: "https", hostname: "cdn.bsky.app", port: "", pathname: "/img/**", search: "" }],
    maximumRedirects: 0,
  },
  serverExternalPackages: [
    "sst",
    "@atcute/client",
    "@atcute/identity",
    "@atcute/identity-resolver",
    "@atcute/identity-resolver-node",
    "@atcute/bluesky",
    "@atcute/crypto",
    "@atcute/multibase"
  ],

  transpilePackages: ["@atpassport/client"],

  outputFileTracingRoot: path.join(__dirname, "..", ".."),
  turbopack: {
    root: path.join(__dirname, "..", ".."),
  },
  experimental: {
    serverActions: {
      allowedOrigins: ['dev.atpassport.net', 'localhost:3001'],
    },
  },
  allowedDevOrigins: ['dev.atpassport.net', 'localhost:3001'],

  async headers() {
    const isProduction = process.env.NEXT_PUBLIC_URL === 'https://atpassport.net';
    const commonHeaders = [
      {
        key: "X-Frame-Options",
        value: "DENY",
      },
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },
      {
        key: "Referrer-Policy",
        value: "strict-origin-when-cross-origin",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
      },
    ];

    if (isProduction) {
      commonHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      });
    }

    if (!isProduction) {
      commonHeaders.push({
        key: "X-Robots-Tag",
        value: "noindex, nofollow",
      });
    }

    const noCacheHeaders = [
      {
        key: "Cache-Control",
        value: "private, no-store, max-age=0, must-revalidate",
      },
      {
        key: "Pragma",
        value: "no-cache",
      },
      {
        key: "Vary",
        value: "Cookie",
      },
    ];

    const publicMetadataHeaders = [
      {
        key: "Cache-Control",
        value: "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400",
      },
    ];

    const publicAssetHeaders = [
      {
        key: "Cache-Control",
        value: "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      },
    ];

    return [
      {
        source: "/:path*",
        headers: commonHeaders,
      },
      {
        source: "/:locale/authentication",
        has: [{ type: "query", key: "boarding_token" }],
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/((?!_next/static|_next/image|icon128\\.png|icon128\\.svg|fedcm-icon128\\.png|atpassportOgp\\.png|llms\\.txt|\\.well-known/|fedcm/config\\.json|oauth-client-metadata\\.json).*)",
        headers: noCacheHeaders,
      },
      {
        source: "/llms.txt",
        headers: publicMetadataHeaders,
      },
      {
        source: "/.well-known/did.json",
        headers: publicMetadataHeaders,
      },
      {
        source: "/.well-known/web-identity",
        headers: publicMetadataHeaders,
      },
      {
        source: "/fedcm/config.json",
        headers: publicMetadataHeaders,
      },
      {
        source: "/oauth-client-metadata.json",
        headers: publicMetadataHeaders,
      },
      {
        source: "/icon128.png",
        headers: publicAssetHeaders,
      },
      {
        source: "/icon128.svg",
        headers: publicAssetHeaders,
      },
      {
        source: "/fedcm-icon128.png",
        headers: publicAssetHeaders,
      },
      {
        source: "/atpassportOgp.png",
        headers: publicAssetHeaders,
      },
      ...(process.env.NODE_ENV === 'development' ? [{
        source: '/_next/static/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store, max-age=0, must-revalidate' },
          { key: 'CDN-Cache-Control', value: 'no-store' },
          { key: 'Cloudflare-CDN-Cache-Control', value: 'no-store' },
        ],
      }] : []),
    ];
  },

  webpack(config, { isServer }) {
    if (process.env.E2E_COVERAGE === "true" && !isServer) {
      config.module.rules.push({
        test: /\.[jt]sx?$/,
        include: [
          path.join(__dirname, "src", "app"),
          path.join(__dirname, "src", "components"),
          path.join(__dirname, "src", "providers"),
        ],
        exclude: [
          /\.test\.[jt]sx?$/,
          /__tests__/,
          /\/test\//,
          /\/proxy\.ts$/,
          /\/developers\/verify\/DeveloperPortal\.tsx$/,
          /\/developers\/verify\/DomainList\.tsx$/,
          /\/developers\/verify\/VerifyDomainStepper\.tsx$/,
          /\/example\/ExampleAppClient\.tsx$/,
          /\/AuthAccountItem\.tsx$/,
          /\/AuthAccountList\.tsx$/,
          /\/AssociationListClient\.tsx$/,
          /\/BlueskyEmbedManager\.tsx$/,
          /\/CustomBadge\.tsx$/,
          /\/Header\.tsx$/,
          /\/RegisterForm\.tsx$/,
          /\/ShareModal\.tsx$/,
          /\.d\.ts$/,
        ],
        use: {
          loader: "babel-loader",
          options: {
            babelrc: false,
            configFile: false,
            presets: ["next/babel"],
            plugins: [
              [
                "istanbul",
                {
                  cwd: __dirname,
                  extension: [".ts", ".tsx"],
                  exclude: [
                    "src/**/*.test.*",
                    "src/**/__tests__/**",
                    "src/test/**",
                    "src/proxy.ts",
                    "src/**/*.d.ts",
                  ],
                },
              ],
            ],
            cacheDirectory: true,
          },
        },
      });
    }

    return config;
  },
};

export default withNextIntl(nextConfig);
