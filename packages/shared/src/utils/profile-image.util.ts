import { cdnOrigins } from "../constants/cdn.constant.js";

const LOCAL_OBJECT_URL_PROTOCOL = "blob:";

const cdnOriginSet: ReadonlySet<string> = new Set(cdnOrigins);

export function profileImageSrc(image: string | null | undefined): string | null {
  if (!image || !URL.canParse(image)) {
    return null;
  }

  const url = new URL(image);

  return url.protocol === LOCAL_OBJECT_URL_PROTOCOL || cdnOriginSet.has(url.origin)
    ? url.href
    : null;
}
