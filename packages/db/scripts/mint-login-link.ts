import type { Prisma } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import * as z from "zod";
import { disconnectDatabase, prisma } from "../src/node.js";
import { upsertCredentialAccount } from "../src/seed/credential-account.js";
import {
  buildLoginLink,
  generateToken,
  LOGIN_LINK_TTL_DAYS,
  magicLinkIdentifier,
  magicLinkValue,
} from "../src/seed/login-link.js";
import { ensurePersonalOrganization } from "../src/seed/personal-organization.js";
import { loadDevScriptEnv } from "./dev-script-env.js";

const PASSWORD_BYTES = 12;
const DAY_MS = 24 * 60 * 60_000;
const DEV_SUBSCRIPTION_PERIOD_DAYS = 30;

type RandomAddress = Pick<
  Prisma.BillingAddressCreateInput,
  "city" | "line1" | "postalCode" | "state"
>;

interface CityBlock {
  city: string;
  postalCode: string;
  state: string;
  street: string;
}

const CITY_BLOCKS: CityBlock[] = [
  { city: "San Francisco", postalCode: "94105", state: "CA", street: "Market St" },
  { city: "Austin", postalCode: "78701", state: "TX", street: "Congress Ave" },
  { city: "Seattle", postalCode: "98101", state: "WA", street: "Pine St" },
  { city: "Denver", postalCode: "80202", state: "CO", street: "Larimer St" },
  { city: "New York", postalCode: "10001", state: "NY", street: "W 23rd St" },
];

function parseEmail(argv: string[]): string {
  const [email, ...rest] = argv;

  if (email === undefined || rest.length > 0) {
    console.error("usage: bun run --cwd packages/db db:mint-login-link <email>");
    process.exit(1);
  }

  if (!z.email().safeParse(email).success) {
    console.error(`invalid email: ${email}`);
    process.exit(1);
  }

  return email;
}

function generatePassword(): string {
  return randomBytes(PASSWORD_BYTES).toString("base64url");
}

function randomAddress(): RandomAddress {
  const block = CITY_BLOCKS[randomInt(CITY_BLOCKS.length)];

  if (block === undefined) {
    throw new Error("empty address pool");
  }

  return {
    city: block.city,
    line1: `${randomInt(100, 9999)} ${block.street}`,
    postalCode: block.postalCode,
    state: block.state,
  };
}

const email = parseEmail(process.argv.slice(2));
const { appUrl, baseUrl } = loadDevScriptEnv("mint-login-link");

try {
  const name = email.slice(0, email.indexOf("@"));
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  const token = generateToken();
  const address = randomAddress();

  const user = await prisma.user.upsert({
    create: { id: randomUUID(), email, name, emailVerified: true },
    update: { emailVerified: true },
    where: { email },
  });

  await upsertCredentialAccount(prisma, user.id, passwordHash);
  const organizationId = await ensurePersonalOrganization(prisma, user.id, name);

  await prisma.organizationSubscription.upsert({
    create: {
      organizationId,
      plan: "organization",
      paddleSubscriptionId: `sub_dev_${organizationId}`,
      status: "active",
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + DEV_SUBSCRIPTION_PERIOD_DAYS * DAY_MS),
    },
    update: {},
    where: { organizationId },
  });

  const organization = await prisma.organization.findUniqueOrThrow({
    select: { slug: true },
    where: { id: organizationId },
  });

  await prisma.billingAddress.upsert({
    create: { ...address, country: "US", name, organization: { connect: { id: organizationId } } },
    update: { ...address, country: "US", name },
    where: { organizationId },
  });

  await prisma.verification.create({
    data: {
      expiresAt: new Date(Date.now() + LOGIN_LINK_TTL_DAYS * DAY_MS),
      id: randomUUID(),
      identifier: magicLinkIdentifier(token),
      value: magicLinkValue(email, name),
    },
  });

  const organizationSlug = organization.slug;

  console.log(`email:      ${email}`);
  console.log(`password:   ${password}`);
  console.log(`organization slug:  ${organizationSlug} (dev "organization" subscription)`);
  console.log(`login link: ${buildLoginLink(token, baseUrl, appUrl)}`);
  console.log(`expires:    ${LOGIN_LINK_TTL_DAYS} days, single use`);
} catch (err: unknown) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
  process.exit(process.exitCode ?? 0);
}
