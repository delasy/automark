import { type Product, repositories } from "@huglead/db";
import { time } from "@huglead/shared/constants";
import type { SetupIssue } from "@huglead/shared/dtos";
import { claimOnce, readClaim, releaseClaim } from "../../lib/claims.js";
import { profileHash } from "../person.js";
import { isBuildStalled } from "../profile/build-stalled.js";

type FailureKind = "counted" | "free";

interface SetupFailure {
  kind: FailureKind;
  startedAt: number;
}

const KEPT_MS = time.ONE_WEEK;
const SEPARATOR = "|";
const UNREAD_KEPT_MS = time.THIRTY_DAYS;

function failureKey(productId: string): string {
  return `engine:setup-failure:${productId}`;
}

export async function forgetSetupFailure(productId: string): Promise<void> {
  await releaseClaim(failureKey(productId));
}

export async function recordSetupFailure(
  { id, updatedAt }: Product,
  kind: FailureKind,
): Promise<void> {
  await forgetSetupFailure(id);
  await claimOnce(failureKey(id), KEPT_MS, [kind, updatedAt.getTime()].join(SEPARATOR));
}

async function lastSetupFailure(productId: string): Promise<SetupFailure | null> {
  const value = await readClaim(failureKey(productId));

  if (value === null) {
    return null;
  }

  const [kind, startedAt] = value.split(SEPARATOR);
  return { kind: kind === "free" ? kind : "counted", startedAt: Number(startedAt) };
}

export async function recordStalledSetup(product: Product): Promise<void> {
  if (isBuildStalled(product) && (await lastSetupFailure(product.id)) === null) {
    await recordSetupFailure(product, "counted");
  }
}

async function failureOfLastTry({ id, updatedAt }: Product): Promise<SetupFailure | null> {
  const failure = await lastSetupFailure(id);
  return failure?.startedAt === updatedAt.getTime() ? failure : null;
}

export async function hasTryEnded(product: Product): Promise<boolean> {
  return isBuildStalled(product) || (await failureOfLastTry(product)) !== null;
}

export async function mayRestartFreely(product: Product): Promise<boolean> {
  return (await failureOfLastTry(product))?.kind === "free";
}

export async function isSetupDelayed(product: Product): Promise<boolean> {
  if (product.status !== "building") {
    return false;
  }

  const access = await repositories.engineAccess.ofProduct(product.id);

  return (
    access?.isPaying === true &&
    (isBuildStalled(product) || (await lastSetupFailure(product.id)) !== null)
  );
}

function unreadKey({ id, url }: Product): string {
  return `engine:unread-website:${id}:${profileHash(url ?? "")}`;
}

export async function rememberWebsite(product: Product, wasRead: boolean): Promise<void> {
  if (wasRead || product.url === null) {
    await releaseClaim(unreadKey(product));
  } else {
    await claimOnce(unreadKey(product), UNREAD_KEPT_MS);
  }
}

export async function setupIssueOf(product: Product): Promise<SetupIssue | null> {
  if (await isSetupDelayed(product)) {
    return "delayed";
  }

  const isUnread =
    product.status === "needs_description" &&
    product.description === null &&
    (await readClaim(unreadKey(product))) !== null;

  return isUnread ? "unreadable_website" : null;
}
