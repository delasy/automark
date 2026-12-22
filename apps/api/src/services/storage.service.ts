import {
  DeleteObjectCommand,
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../env.js";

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
}

export const storageService = new StorageService();
