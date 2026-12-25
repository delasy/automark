import type { Prisma } from "@prisma/client";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { randomUUID } from "node:crypto";
import * as readline from "node:readline/promises";
import { disconnectDatabase, prisma } from "../src/node.js";
import { upsertCredentialAccount } from "../src/seed/credential-account.js";
import { ensurePersonalOrganization } from "../src/seed/personal-organization.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEY_BACKSPACE = 8;
const KEY_CTRL_C = 3;
const KEY_CTRL_D = 4;
const KEY_DELETE = 127;
const KEY_NEWLINE = 10;
const KEY_PRINTABLE_MIN = 32;
const KEY_RETURN = 13;
const MIN_PASSWORD_LENGTH = 8;

interface AskIo {
  input: NodeJS.ReadStream;
  output: NodeJS.WriteStream;
}

interface KeypressInput {
  isTTY?: boolean;
  on(event: "data", listener: (chunk: Buffer) => void): void;
  pause(): void;
  removeListener(event: "data", listener: (chunk: Buffer) => void): void;
  resume(): void;
  setRawMode(mode: boolean): void;
}

interface PromptOutput {
  write(text: string): void;
}

interface HiddenIo {
  input: KeypressInput;
  output: PromptOutput;
}

interface Prompter {
  ask(question: string): Promise<string>;
  askHidden(question: string): Promise<string>;
}

interface Reporter {
  error(message: string): void;
  log(message: string): void;
}

interface UserStore {
  findUnique(args: { where: { email: string } }): Promise<{ name: string } | null>;
  upsert(args: {
    create: Prisma.UserUncheckedCreateInput;
    update: Prisma.UserUncheckedUpdateInput;
    where: { email: string };
  }): Promise<{ id: string }>;
}

interface RunDeps {
  ensureOrganization: (userId: string, userName: string) => Promise<string>;
  hashPassword: (password: string) => Promise<string>;
  prompter: Prompter;
  reporter: Reporter;
  saveCredential: (userId: string, passwordHash: string) => Promise<void>;
  users: UserStore;
}

const auth = betterAuth({
  baseURL: "http://localhost:4000",
  secret: "upsert-user-script-secret-not-used-for-password-hashing",
  database: prismaAdapter(prisma, { provider: "sqlite" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
  },
});

const askIo: AskIo = { input: process.stdin, output: process.stdout };

const hiddenIo: HiddenIo = {
  input: {
    isTTY: process.stdin.isTTY,
    on: (event, listener) => {
      process.stdin.on(event, listener);
    },
    pause: () => {
      process.stdin.pause();
    },
    removeListener: (event, listener) => {
      process.stdin.removeListener(event, listener);
    },
    resume: () => {
      process.stdin.resume();
    },
    setRawMode: (mode) => {
      process.stdin.setRawMode(mode);
    },
  },
  output: process.stdout,
};

async function ask(io: AskIo, question: string): Promise<string> {
  const rl = readline.createInterface({ input: io.input, output: io.output });

  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

function askHidden(io: HiddenIo, question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const { input, output } = io;
    let value = "";

    const finish = (callback: () => void): void => {
      input.removeListener("data", onData);

      if (input.isTTY) {
        input.setRawMode(false);
      }

      input.pause();
      output.write("\n");
      callback();
    };

    const onData = (chunk: Buffer): void => {
      for (const char of chunk.toString("utf8")) {
        const code = char.charCodeAt(0);

        if (code === KEY_RETURN || code === KEY_NEWLINE || code === KEY_CTRL_D) {
          finish(() => resolve(value));
          return;
        }

        if (code === KEY_CTRL_C) {
          finish(() => reject(new Error("Aborted")));
          return;
        }

        if (code === KEY_BACKSPACE || code === KEY_DELETE) {
          if (value.length > 0) {
            value = value.slice(0, -1);
            output.write("\b \b");
          }

          continue;
        }

        if (code >= KEY_PRINTABLE_MIN) {
          value += char;
          output.write("*");
        }
      }
    };

    output.write(question);

    if (input.isTTY) {
      input.setRawMode(true);
    }

    input.resume();
    input.on("data", onData);
  });
}

async function readEmail(prompter: Prompter, reporter: Reporter): Promise<string> {
  while (true) {
    const email = (await prompter.ask("Email: ")).toLowerCase();

    if (EMAIL_PATTERN.test(email)) {
      return email;
    }

    reporter.error("  Please enter a valid email address.");
  }
}

async function readName(prompter: Prompter, reporter: Reporter): Promise<string> {
  while (true) {
    const name = await prompter.ask("Name:  ");

    if (name.length > 0) {
      return name;
    }

    reporter.error("  Name is required.");
  }
}

async function readPassword(prompter: Prompter, reporter: Reporter): Promise<string> {
  while (true) {
    const password = await prompter.askHidden("Password: ");

    if (password.length < MIN_PASSWORD_LENGTH) {
      reporter.error(`  Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      continue;
    }

    if ((await prompter.askHidden("Confirm:  ")) !== password) {
      reporter.error("  Passwords do not match.");
      continue;
    }

    return password;
  }
}

async function run(deps: RunDeps): Promise<void> {
  const { ensureOrganization, hashPassword, prompter, reporter, saveCredential, users } = deps;

  reporter.log("Upsert a user — create a new user or reset an existing one's password.\n");

  const email = await readEmail(prompter, reporter);
  const name = await readName(prompter, reporter);
  const password = await readPassword(prompter, reporter);

  const existing = await users.findUnique({ where: { email } });
  const renamed = existing && existing.name !== name ? ` (was "${existing.name}")` : "";

  reporter.log(
    `\nAbout to ${existing ? "UPDATE existing user and RESET password" : "CREATE new user"}:`,
  );
  reporter.log(`  email: ${email}`);
  reporter.log(`  name:  ${name}${renamed}`);

  if (!["y", "yes"].includes((await prompter.ask("\nProceed? [y/N] ")).toLowerCase())) {
    reporter.log("Aborted. No changes made.");
    return;
  }

  const passwordHash = await hashPassword(password);

  const user = await users.upsert({
    create: { id: randomUUID(), email, name, emailVerified: true },
    update: { name, emailVerified: true },
    where: { email },
  });

  await saveCredential(user.id, passwordHash);
  await ensureOrganization(user.id, name);
  reporter.log(existing ? `\n✓ Updated ${email} and reset password.` : `\n✓ Created ${email}.`);
}

run({
  ensureOrganization: (userId, userName) => ensurePersonalOrganization(prisma, userId, userName),
  hashPassword: async (password) => (await auth.$context).password.hash(password),
  prompter: {
    ask: (question) => ask(askIo, question),
    askHidden: (question) => askHidden(hiddenIo, question),
  },
  reporter: {
    error: (message) => {
      console.error(message);
    },
    log: (message) => {
      console.log(message);
    },
  },
  saveCredential: (userId, passwordHash) => upsertCredentialAccount(prisma, userId, passwordHash),
  users: prisma.user,
})
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
    process.exit(process.exitCode ?? 0);
  });
