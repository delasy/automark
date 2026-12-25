import {
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NotFound,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { timeoutSignal } from "@huglead/async-utils";
import { time } from "@huglead/shared/constants";
import { env } from "../env.js";
import { discardBody } from "../lib/http-body.js";

export interface PresignPutInput {
  key: string;
  contentType: string;
  contentLength?: number;
  ttlSeconds: number;
}

export interface ObjectHead {
  contentLength: number | null;
  contentType: string | null;
}

const R2_REGION = "auto";
const LISTED_KEY = /(?<=<Key>)[^<]+(?=<\/Key>)/g;
const LIST_PAGE_SIZE = 100;
const DELETED_PAGES_PER_CALL = 2;
const LIST_TTL_SECONDS = time.ONE_MINUTE / time.ONE_SECOND;

function signedPutHeaders(): Set<string> {
  return new Set(["content-type"]);
}

function normalizeObjectHead(response: {
  ContentLength?: number;
  ContentType?: string;
}): ObjectHead {
  return {
    contentLength: response.ContentLength ?? null,
    contentType: response.ContentType ?? null,
  };
}

export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  public constructor() {
    this.bucket = env.R2_PUBLIC_BUCKET;

    this.client = new S3Client({
      region: R2_REGION,
      endpoint: env.R2_ENDPOINT ?? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      forcePathStyle: env.R2_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.R2_PUBLIC_ACCESS_KEY_ID,
        secretAccessKey: env.R2_PUBLIC_SECRET_ACCESS_KEY,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
    });
  }

  public async presignPublicPut(input: PresignPutInput): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: input.key,
      ContentType: input.contentType,
      ContentLength: input.contentLength,
    });

    return getSignedUrl(this.client, command, {
      expiresIn: input.ttlSeconds,
      signableHeaders: signedPutHeaders(),
    });
  }

  public async putPublicObject(
    key: string,
    body: Buffer | Uint8Array,
    contentType: string,
    cacheControl?: string,
  ): Promise<void> {
    if (env.E2E) {
      return;
    }

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: cacheControl,
      }),
    );
  }

  public async deletePublicObject(key: string): Promise<void> {
    if (env.E2E) {
      return;
    }

    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  public async deletePublicFolder(path: string): Promise<void> {
    if (env.E2E) {
      return;
    }

    let keys = await this.listPublicKeys(path);

    for (let page = 0; keys.length > 0; page += 1) {
      if (page === DELETED_PAGES_PER_CALL) {
        throw new Error("Storage folder has more files than one call deletes");
      }

      await Promise.all(keys.map((key) => this.deletePublicObject(key)));
      keys = await this.listPublicKeys(path, keys.at(-1));
    }
  }

  public async publicObjectHead(key: string): Promise<ObjectHead | null> {
    if (env.E2E) {
      return { contentLength: 0, contentType: "image/png" };
    }

    try {
      const response = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );

      return normalizeObjectHead(response);
    } catch (err) {
      if (err instanceof NotFound) {
        return null;
      }

      throw err;
    }
  }

  private async listPublicKeys(path: string, after?: string): Promise<string[]> {
    const url = await getSignedUrl(
      this.client,
      new ListObjectsV2Command({
        Bucket: this.bucket,
        MaxKeys: LIST_PAGE_SIZE,
        Prefix: `${path}/`,
        StartAfter: after,
      }),
      { expiresIn: LIST_TTL_SECONDS },
    );
    const response = await fetch(url, { signal: timeoutSignal(time.TEN_SECONDS) });

    if (!response.ok) {
      await discardBody(response);
      throw new Error(`Storage answered ${String(response.status)} to a listing`);
    }

    return (await response.text()).match(LISTED_KEY) ?? [];
  }
}

export const storageService = new StorageService();
