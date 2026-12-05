import type { NextConfig } from "next";

// Sent with every answer. What a page may load is set per request, in proxy.ts.
const EVERYWHERE = [
  // A file is what the server says it is, never what a browser guesses.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // No other site may show Londa inside itself. (Older browsers read this one; newer read frame-ancestors.)
  { key: "X-Frame-Options", value: "DENY" },
  // Another site learns only that someone came from Londa, never which screen or which player.
  { key: "Referrer-Policy", value: "same-origin" },
  // Londa uses none of these, so no script on its pages may either.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

// Browsers act on this only over https, so it does nothing on a developer's own machine.
const HTTPS_ONLY = { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" };

// An answer from the API is data. Opened on its own in a browser it may load and run nothing.
const API_ONLY = { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" };

// Nothing about an operator is kept by a proxy or a shared computer's cache.
const NOT_KEPT = { key: "Cache-Control", value: "no-store" };

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // The PDF printer (lib/export/pdf.ts) drives a real browser: it is loaded at run time, not bundled.
  // So is ssh2 (lib/connectors/sftp.ts), which looks for an optional native part as it starts.
  serverExternalPackages: ["playwright-core", "pg-boss", "ssh2"],
  async headers() {
    return [
      { source: "/:path*", headers: [...EVERYWHERE, HTTPS_ONLY] },
      { source: "/api/:path*", headers: [API_ONLY, NOT_KEPT] },
    ];
  },
};

export default config;
