import { repositories } from "@huglead/db";
import { avatarLimits, isAvatarMediaType, time } from "@huglead/shared/constants";
import type { AvatarPresignBody } from "@huglead/shared/validators";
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
import {
  parseMediaType,
  publicImagePrefix,
  PublicImages,
  publicImageUrl,
  type PresignedImage,
} from "./public-images.service.js";
import { storageService, type StorageService } from "./storage.service.js";

export interface PresignAvatarInput {
  userId: string;
  request: AvatarPresignBody;
}

const MAX_AVATAR_REDIRECTS = 3;
const AVATAR_FETCH_TIMEOUT_MS = time.TEN_SECONDS;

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
  public readonly cdnPrefix = publicImagePrefix();

  public constructor(private readonly storage: StorageService) {}

  public async presign(input: PresignAvatarInput): Promise<PresignedImage> {
    return this.imagesOf(input.userId).presign(input.request);
  }

  public async confirm(userId: string, publicUrl: string): Promise<string> {
    const images = this.imagesOf(userId);
    const key = images.requireKeyOf(publicUrl);

    const [user] = await Promise.all([
      repositories.user.findById(userId),
      images.assertUploaded(key),
    ]);

    const previousKey = user?.image ? images.keyOf(user.image) : null;
    await repositories.user.updateImage(userId, publicUrl);

    if (previousKey && previousKey !== key) {
      await images.bestEffortDelete(previousKey);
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

    const mediaType = parseMediaType(fetched.headers.get("content-type"));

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

    const key = this.imagesOf(userId).newKey(mediaType);

    await this.storage.putPublicObject(key, body, mediaType);

    const publicUrl = publicImageUrl(key);
    await repositories.user.updateImage(userId, publicUrl);

    return publicUrl;
  }

  public async remove(userId: string): Promise<void> {
    const user = await repositories.user.findById(userId);
    const images = this.imagesOf(userId);
    const key = user?.image ? images.keyOf(user.image) : null;

    await repositories.user.updateImage(userId, null);

    if (key) {
      await images.bestEffortDelete(key);
    }
  }

  private imagesOf(userId: string): PublicImages {
    return new PublicImages(this.storage, {
      path: `avatars/${userId}`,
      deleteReport: { stage: "avatar-delete-object", userId },
    });
  }
}

export const avatarService = new AvatarService(storageService);
