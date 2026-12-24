import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";
const contentSecurityPolicy = "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; script-src 'self' 'unsafe-inline'" + (isDevelopment ? " 'unsafe-eval'" : "") + " https://www.googletagmanager.com https://www.gstatic.com https://www.google.com https://www.recaptcha.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://www.google-analytics.com https://*.google-analytics.com; frame-src https://www.google.com https://www.recaptcha.net";

const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "satelitegeneralhospital.firebasestorage.app";

const nextConfig: NextConfig = {
  // Photos uploaded in the admin gallery are served from Firebase Storage.
  images: {
    remotePatterns: [{ protocol: "https", hostname: "firebasestorage.googleapis.com", pathname: `/v0/b/${storageBucket}/o/**` }],
  },
  output: "standalone",
  serverExternalPackages: ["@google-cloud/tasks", "google-auth-library"],
  outputFileTracingIncludes: {
    "/*": ["./node_modules/@google-cloud/tasks/build/protos/**/*"],
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.satellitegeneralhospital.com" }],
        destination: "https://satellitegeneralhospital.com/:path*",
        permanent: true,
      },
      // App Hosting can pass the original host in x-forwarded-host, so the rule above alone does not always match.
      {
        source: "/:path*",
        has: [{ type: "header", key: "x-forwarded-host", value: "www.satellitegeneralhospital.com" }],
        destination: "https://satellitegeneralhospital.com/:path*",
        permanent: true,
      },
      // One URL per topic: the standalone pages hold the full content (and the telemedicine request form).
      { source: "/services/telemedicine", destination: "/telemedicine", permanent: true },
      { source: "/services/health-screening", destination: "/screening", permanent: true },
    ];
  },
};

export default nextConfig;
