/** True when the environment runs on generated data. The ribbon follows this and nothing else. */
export function isSampleData(): boolean {
  return process.env.SAMPLE_DATA === "1";
}

/**
 * True for the sample-data demo on a host with no long-lived process and no disk of its own
 * (Vercel). There is no worker there: short background work runs straight after the answer is
 * sent, and files are not imported. Never set for an operator's real data.
 */
export function isHostedDemo(): boolean {
  return process.env.LONDA_HOSTED_DEMO === "1" && isSampleData();
}

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
  return url;
}

const LOCAL = new Set(["localhost", "127.0.0.1"]);

/**
 * Where the product itself connects: as `londa_app`, the role that cannot step around Row-Level
 * Security (Phase 11). DATABASE_URL stays the owner's, for migrations and for the tests' own reading.
 * On this machine the address is worked out from the owner's. Anywhere else it must be given.
 */
export function appDatabaseUrl(): string {
  const given = process.env.DATABASE_APP_URL;
  if (given) return given;
  const owner = new URL(databaseUrl());
  if (!LOCAL.has(owner.hostname)) {
    throw new Error("DATABASE_APP_URL is not set. The product connects as the restricted role londa_app, never as the owner.");
  }
  owner.username = "londa_app";
  owner.password = "londa_app";
  return owner.toString();
}
