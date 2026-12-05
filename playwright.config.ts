import { defineConfig } from "@playwright/test";

const PORT = 3210;

// The clock is fixed so the week and the freshness line are the same on every run.
export const FIXED_NOW = "2026-12-03T08:00:00+02:00";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1280, height: 800 } },
  webServer: {
    command: `npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/desk`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      LONDA_FIXED_NOW: FIXED_NOW,
      SAMPLE_DATA: "1",
      // A stand-in for the assistant, so plain-language filters are tested without a key or a network (lib/ai/filters.ts).
      LONDA_AI_FAKE: "1",
      DATABASE_URL: process.env.DATABASE_URL ?? "postgres://londa:londa@localhost:5440/londa",
      // Sign-in (Phase 10). Test values: the tests' database is reset on every run, so nothing
      // made with them outlives it. Sign-in limits are switched off so the tests can sign in often.
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      BETTER_AUTH_SECRET: "tests-only-secret-not-for-any-real-environment-0001",
      LONDA_SECRETS_KEY: "dGVzdHMtb25seS1rZXktMzItYnl0ZXMtbG9uZy0wMDE=",
      LONDA_AUTH_RATE_LIMIT: "off",
      // Connectors (Phase 14A). The tests stand their SFTP servers up on this machine, so a private
      // address is allowed here and nowhere else. The minute-by-minute check is run by hand, so a
      // test decides when a look happens. A file need hold still only briefly before it is taken.
      LONDA_CONNECTOR_PRIVATE: "allow",
      LONDA_CONNECTORS: "off",
      LONDA_RHYTHM: "off",
      LONDA_CONNECTOR_SETTLE_MS: "300",
    },
  },
});
