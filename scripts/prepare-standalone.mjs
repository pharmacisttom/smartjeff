/**
 * Make `.next/standalone` self-contained for the PM2 release path.
 * Next.js copies traced server files only; static assets and public files must
 * be placed beside server.js manually. Root .env is loaded by Node's
 * `--env-file=.env` in ecosystem.config.js, so stale copies are removed.
 */
import { cp, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const standalone = path.join(root, ".next", "standalone");

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

if (!(await exists(path.join(standalone, "server.js")))) {
  throw new Error("STANDALONE_BUILD_MISSING: run next build first");
}

await rm(path.join(standalone, ".next", "static"), {
  recursive: true,
  force: true,
});
await cp(path.join(root, ".next", "static"), path.join(standalone, ".next", "static"), {
  recursive: true,
});

await rm(path.join(standalone, "public"), { recursive: true, force: true });
await cp(path.join(root, "public"), path.join(standalone, "public"), {
  recursive: true,
});

for (const name of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  await rm(path.join(standalone, name), { force: true });
}

console.log("Standalone bundle prepared with static, public assets and no embedded env file.");
