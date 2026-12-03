import { execSync } from "node:child_process";

/** Every run starts from a freshly migrated and seeded database. */
export default function globalSetup() {
  execSync("npm run db:reset", { stdio: "inherit" });
}
