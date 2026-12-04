import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // The PDF printer (lib/export/pdf.ts) drives a real browser: it is loaded at run time, not bundled.
  serverExternalPackages: ["playwright-core", "pg-boss"],
};

export default config;
