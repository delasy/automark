import { repositories } from "@automark/db";
import {
  avatarLimits,
  avatarMediaTypeExtensions,
  isAvatarMediaType,
  time,
} from "@automark/shared/constants";
import type { AvatarPresignBody } from "@automark/shared/validators";
import { randomUUID } from "node:crypto";
import { env } from "../env.js";
import { reportError } from "../lib/error-reporting.js";
import { discardBody } from "../lib/http-body.js";
import { readCappedBody } from "../lib/read-capped-body.js";
import {
  createPinnedAgent,
  redirectTarget,
  type PinnedAgent,
  type PinnedHeaders,
} from "../lib/web/pinned-agent.js";
import { assertPublicUrlWithDns } from "../lib/web/ssrf.js";
import { storageService, type StorageService } from "./storage.service.js";

export interface PresignAvatarInput {
  userId: string;
  request: AvatarPresignBody;
}

export interface PresignAvatarResult {
  uploadUrl: string;
  publicUrl: string;
}

const AVATAR_KEY_PREFIX = "avatars/";
const MAX_AVATAR_REDIRECTS = 3;
const AVATAR_FETCH_TIMEOUT_MS = time.TEN_SECONDS;

function avatarObjectKey(userId: string): string {
  return `${AVATAR_KEY_PREFIX}${userId}/${randomUUID()}`;
}

function parseResponseMediaType(header: string | null): string | null {
  if (!header) {
    return null;
  }

  const mediaType = header.split(";")[0]?.trim().toLowerCase();
  return mediaType && mediaType.length > 0 ? mediaType : null;
}

interface FetchedAvatar {
  body: ReadableStream<Uint8Array>;
  headers: PinnedHeaders;
}

async function followAvatarUrl(agent: PinnedAgent, rawUrl: string): Promise<FetchedAvatar | null> {
  const deadline = AbortSignal.timeout(AVATAR_FETCH_TIMEOUT_MS);
  let target = rawUrl;

  for (let hop = 0; hop <= MAX_AVATAR_REDIRECTS; hop++) {
    const validated = await assertPublicUrlWithDns(target);

    if (!validated.ok) {
      return null;
    }

    agent.pin(validated.url.hostname, validated.addresses);

    const response = await agent.fetch(validated.url.toString(), { signal: deadline });
    const next = redirectTarget(response, validated.url);

    if (next !== null) {
      await discardBody(response);
      target = next;
      continue;
    }

    if (!response.ok || response.body === null) {
      await discardBody(response);
      return null;
    }

    return { body: response.body, headers: response.headers };
  }

  return null;
}

export class AvatarService {
  public readonly cdnPrefix: string;

  public constructor(private readonly storage: StorageService) {
    this.cdnPrefix = `${env.CDN_URL.replace(/\/+$/, "")}/`;
  }

  public async presign(input: PresignAvatarInput): Promise<PresignAvatarResult> {
    const ext = avatarMediaTypeExtensions[input.request.mediaType];
    const key = `${avatarObjectKey(input.userId)}.${ext}`;

    const uploadUrl = await this.storage.presignPublicPut({
      key,
      contentType: input.request.mediaType,
      contentLength: input.request.sizeBytes,
      ttlSeconds: avatarLimits.SIGNED_PUT_TTL_SECONDS,
    });

    return { uploadUrl, publicUrl: this.publicUrlForKey(key) };
  }

  public async confirm(userId: string, publicUrl: string): Promise<string> {
    const key = this.keyFromOwnedUrl(userId, publicUrl);

    if (!key) {
      throw new AvatarUrlNotOwnedError();
    }

    const [head, user] = await Promise.all([
      this.storage.publicObjectHead(key),
      repositories.user.findById(userId),
    ]);

    if (!head) {
      throw new AvatarObjectMissingError();
    }

    if (head.contentLength !== null && head.contentLength > avatarLimits.MAX_BYTES) {
      await this.bestEffortDelete(userId, key);
      throw new AvatarObjectTooLargeError();
    }

    const storedMediaType = parseResponseMediaType(head.contentType);

    if (storedMediaType === null || !isAvatarMediaType(storedMediaType)) {
      await this.bestEffortDelete(userId, key);
      throw new AvatarObjectMediaTypeError();
    }

    const previousKey = user?.image ? this.keyFromOwnedUrl(userId, user.image) : null;
    await repositories.user.updateImage(userId, publicUrl);

    if (previousKey && previousKey !== key) {
      await this.bestEffortDelete(userId, previousKey);
    }

    return publicUrl;
  }

  public async storeFromExternalUrl(userId: string, sourceUrl: string): Promise<string | null> {
    if (sourceUrl.startsWith(this.cdnPrefix)) {
      return null;
    }

    const agent = createPinnedAgent();

    try {
      return await this.storeFetchedAvatar(agent, userId, sourceUrl);
    } catch (err) {
      reportError(err, {
        extra: {
          stage: "avatar-store-external",
          sourceUrl,
        },
      });

      return null;
    } finally {
      await agent.release();
    }
  }

  private async storeFetchedAvatar(
    agent: PinnedAgent,
    userId: string,
    sourceUrl: string,
  ): Promise<string | null> {
    const fetched = await followAvatarUrl(agent, sourceUrl);

    if (!fetched) {
      return null;
    }

    const mediaType = parseResponseMediaType(fetched.headers.get("content-type"));

    if (!mediaType || !isAvatarMediaType(mediaType)) {
      return null;
    }

    const declaredLength = Number(fetched.headers.get("content-length"));

    if (Number.isFinite(declaredLength) && declaredLength > avatarLimits.MAX_BYTES) {
      return null;
    }

    const body = await readCappedBody(fetched.body, avatarLimits.MAX_BYTES);

    if (!body) {
      return null;
    }

    const ext = avatarMediaTypeExtensions[mediaType];
    const key = `${avatarObjectKey(userId)}.${ext}`;

    await this.storage.putPublicObject(key, body, mediaType);

    const publicUrl = this.publicUrlForKey(key);
    await repositories.user.updateImage(userId, publicUrl);

    return publicUrl;
  }

  public async remove(userId: string): Promise<void> {
    const user = await repositories.user.findById(userId);
    const key = user?.image ? this.keyFromOwnedUrl(userId, user.image) : null;

    await repositories.user.updateImage(userId, null);

    if (key) {
      await this.bestEffortDelete(userId, key);
    }
  }

  private publicUrlForKey(key: string): string {
    return `${this.cdnPrefix}${key}`;
  }

  private keyFromOwnedUrl(userId: string, url: string): string | null {
    if (!url.startsWith(this.cdnPrefix)) {
      return null;
    }

    const key = url.slice(this.cdnPrefix.length);

    if (!key.startsWith(`${AVATAR_KEY_PREFIX}${userId}/`)) {
      return null;
    }

    return key;
  }

  private async bestEffortDelete(userId: string, key: string): Promise<void> {
    try {
      await this.storage.deletePublicObject(key);
    } catch (err) {
      reportError(err, {
        extra: { stage: "avatar-delete-object", userId, key },
      });
    }
  }
}

export class AvatarUrlNotOwnedError extends Error {
  public constructor() {
    super("avatar url is not owned by this user");
    this.name = "AvatarUrlNotOwnedError";
  }
}

export class AvatarObjectMissingError extends Error {
  public constructor() {
    super("avatar object was not found in storage");
    this.name = "AvatarObjectMissingError";
  }
}

export class AvatarObjectTooLargeError extends Error {
  public constructor() {
    super("avatar object exceeds the maximum allowed size");
    this.name = "AvatarObjectTooLargeError";
  }
}

export class AvatarObjectMediaTypeError extends Error {
  public constructor() {
    super("avatar object is not stored as an allowed image media type");
    this.name = "AvatarObjectMediaTypeError";
  }
}

export const avatarService = new AvatarService(storageService);
