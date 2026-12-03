/** True when the environment runs on generated data. The ribbon follows this and nothing else. */
export function isSampleData(): boolean {
  return process.env.SAMPLE_DATA === "1";
}

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
  return url;
}
