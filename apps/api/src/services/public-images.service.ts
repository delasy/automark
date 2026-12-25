import {
  avatarLimits,
  avatarMediaTypeExtensions,
  errors,
  httpStatus,
  isAvatarMediaType,
  type AvatarMediaType,
} from "@huglead/shared/constants";
import type { AvatarPresignBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { randomUUID } from "node:crypto";
import { env } from "../env.js";
import { reportError } from "../lib/error-reporting.js";
import type { StorageService } from "./storage.service.js";

export interface PresignedImage {
  uploadUrl: string;
  publicUrl: string;
}

export interface PublicImageFolder {
  path: string;
  deleteReport: Record<string, string>;
}

const FILE_NAME = /^[\w-]+\.[a-z]+$/;

export function publicImagePrefix(): string {
  return `${env.CDN_URL.replace(/\/+$/, "")}/`;
}

export function publicImageUrl(key: string): string {
  return `${publicImagePrefix()}${key}`;
}

export function parseMediaType(header: string | null): string | null {
  return header?.split(";")[0]?.trim().toLowerCase() || null;
}

export class PublicImages {
  public constructor(
    private readonly storage: StorageService,
    private readonly folder: PublicImageFolder,
  ) {}

  public newKey(mediaType: AvatarMediaType): string {
    return `${this.folder.path}/${randomUUID()}.${avatarMediaTypeExtensions[mediaType]}`;
  }

  public async presign({ mediaType, sizeBytes }: AvatarPresignBody): Promise<PresignedImage> {
    const key = this.newKey(mediaType);

    const uploadUrl = await this.storage.presignPublicPut({
      key,
      contentType: mediaType,
      contentLength: sizeBytes,
      ttlSeconds: avatarLimits.SIGNED_PUT_TTL_SECONDS,
    });

    return { uploadUrl, publicUrl: publicImageUrl(key) };
  }

  public keyOf(url: string): string | null {
    const folderUrl = publicImageUrl(`${this.folder.path}/`);

    if (!url.startsWith(folderUrl)) {
      return null;
    }

    const fileName = url.slice(folderUrl.length);
    return FILE_NAME.test(fileName) ? `${this.folder.path}/${fileName}` : null;
  }

  public requireKeyOf(url: string): string {
    const key = this.keyOf(url);

    if (key === null) {
      throw new ImageUrlNotOwnedError();
    }

    return key;
  }

  public async assertUploaded(key: string): Promise<void> {
    const head = await this.storage.publicObjectHead(key);

    if (!head) {
      throw new ImageMissingError();
    }

    if (head.contentLength !== null && head.contentLength > avatarLimits.MAX_BYTES) {
      await this.bestEffortDelete(key);
      throw new ImageTooLargeError();
    }

    const mediaType = parseMediaType(head.contentType);

    if (mediaType === null || !isAvatarMediaType(mediaType)) {
      await this.bestEffortDelete(key);
      throw new ImageMediaTypeError();
    }
  }

  public async bestEffortDelete(key: string): Promise<void> {
    try {
      await this.storage.deletePublicObject(key);
    } catch (err) {
      reportError(err, { extra: { ...this.folder.deleteReport, key } });
    }
  }
}

class ImageRefusedError extends HTTPException {
  public constructor(name: string) {
    super(httpStatus.BAD_REQUEST, { message: errors.INVALID_DATA });
    this.name = name;
  }
}

export class ImageUrlNotOwnedError extends ImageRefusedError {
  public constructor() {
    super("ImageUrlNotOwnedError");
  }
}

export class ImageMissingError extends ImageRefusedError {
  public constructor() {
    super("ImageMissingError");
  }
}

export class ImageTooLargeError extends ImageRefusedError {
  public constructor() {
    super("ImageTooLargeError");
  }
}

export class ImageMediaTypeError extends ImageRefusedError {
  public constructor() {
    super("ImageMediaTypeError");
  }
}
