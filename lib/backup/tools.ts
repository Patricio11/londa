// pg_dump and pg_restore, wherever they are. On a server they are on the path. On a developer's
// machine the database runs in a container and so do its tools (LONDA_PG_CONTAINER, by default the
// one docker-compose.yml names).

import { spawn, spawnSync, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";

export interface Target {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
}

export function targetOf(url: string, database?: string): Target {
  const u = new URL(url);
  return { host: u.hostname, port: u.port || "5432", user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: database ?? u.pathname.slice(1) };
}

const onPath = (tool: string): boolean => spawnSync(tool, ["--version"], { stdio: "ignore" }).status === 0;

/** Starts one of the tools against a database. Its input and output are streams, so nothing is held whole. */
export function pgTool(tool: "pg_dump" | "pg_restore", target: Target, args: string[]): ChildProcessByStdio<Writable, Readable, null> {
  if (onPath(tool)) {
    return spawn(tool, ["-h", target.host, "-p", target.port, "-U", target.user, "-d", target.database, ...args], {
      env: { ...process.env, PGPASSWORD: target.password },
      stdio: ["pipe", "pipe", "inherit"],
    });
  }
  const container = process.env.LONDA_PG_CONTAINER ?? "londa-postgres";
  // Inside the container the database is on its own socket, so the host and port are not given.
  return spawn("docker", ["exec", "-i", "-e", `PGPASSWORD=${target.password}`, container, tool, "-U", target.user, "-d", target.database, ...args], {
    stdio: ["pipe", "pipe", "inherit"],
  });
}

export const ended = (child: ChildProcessByStdio<Writable, Readable, null>, what: string): Promise<void> =>
  new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${what} stopped with code ${code}.`))));
  });
