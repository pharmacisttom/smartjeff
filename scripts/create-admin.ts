import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { Writable } from "node:stream";
import { spawnSync } from "node:child_process";
import { hashPassword } from "../src/lib/password";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function readInteractive(): Promise<[string, string, string]> {
  let muted = false;
  const hiddenOutput = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) stdout.write(chunk, encoding);
      callback();
    },
  });
  const prompt = createInterface({ input: stdin, output: hiddenOutput, terminal: true });
  try {
    const email = await prompt.question("Admin email: ");
    const name = await prompt.question("Display name: ");
    stdout.write("Password (minimum 12 characters, hidden): ");
    muted = true;
    const password = await prompt.question("");
    muted = false;
    stdout.write("\n");
    return [email, name, password];
  } finally {
    muted = false;
    prompt.close();
  }
}

/**
 * Non-interactive mode reads exactly three lines from stdin: email, display
 * name, password. It exists for controlled deployment automation; the caller
 * is responsible for protecting the redirected file/pipe.
 */
async function readNonInteractive(): Promise<[string, string, string]> {
  const chunks: Buffer[] = [];
  for await (const chunk of stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const lines = Buffer.concat(chunks).toString("utf8").split(/\r?\n/);
  const [email, name, password] = lines;
  if (typeof email !== "string" || typeof name !== "string" || typeof password !== "string") {
    throw new Error("Non-interactive input needs three lines: email, display name, password");
  }
  return [email, name, password];
}

async function main() {
  const [rawEmail, rawName, password] = stdin.isTTY ? await readInteractive() : await readNonInteractive();
  const email = rawEmail.trim().toLowerCase();
  const name = rawName.trim();

  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("A valid email is required");
  if (!name) throw new Error("Display name is required");
  if (password.length < 12) throw new Error("Password must contain at least 12 characters");
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    throw new Error("Password must include lowercase, uppercase, and a number");
  }

  const passwordHash = await hashPassword(password);
  await prisma.user.upsert({
    where: { email },
    update: { displayName: name, passwordHash, passwordChangedAt: new Date(), passwordExpiresAt: null, mustChangePassword: false, authzVersion: { increment: 1 }, role: "ADMIN", isActive: true, isLocked: false },
    create: { email, displayName: name, passwordHash, role: "ADMIN" },
  });
  // RBAC roles/permissions are required for a fresh production install.
  // Re-running is idempotent and also creates the SUPER_ADMIN assignment
  // for the legacy ADMIN user created above.
  const seed = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/seed-roles.ts"],
    { stdio: "inherit", env: process.env }
  );
  if (seed.status !== 0) {
    throw new Error("Admin created, but RBAC seeding failed. Run npm run db:seed-roles before login.");
  }
  stdout.write("Admin account created or updated securely.\n");
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unable to create admin";
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
