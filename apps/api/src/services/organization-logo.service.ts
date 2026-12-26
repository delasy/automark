import { repositories, type Organization } from "@huglead/db";
import { avatarLimits, errors, httpStatus, time } from "@huglead/shared/constants";
import type { AvatarPresignBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { PublicImages, type PresignedImage } from "./public-images.service.js";
import type { StorageService } from "./storage.service.js";

export type OrganizationLogo = Pick<Organization, "id" | "logoKey">;

const REPLACE_TRIES = 10;
const UPLOAD_LINK_MS = avatarLimits.SIGNED_PUT_TTL_SECONDS * time.ONE_SECOND;

async function replaceLogo(
  { id, logoKey }: OrganizationLogo,
  newKey: string | null,
): Promise<string | null> {
  let current = logoKey;

  for (let attempt = 0; attempt < REPLACE_TRIES; attempt += 1) {
    if (await repositories.organization.replaceLogo(id, current, newKey)) {
      return current;
    }

    const organization = await repositories.organization.findById(id);

    if (organization === null) {
      throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
    }

    current = organization.logoKey;
  }

  throw new Error(`The logo of organization ${id} kept changing`);
}

export function logoFolder(organizationId: string): string {
  return `logos/${organizationId}`;
}

export class OrganizationLogoService {
  public constructor(private readonly storage: StorageService) {}

  public async presign(
    organizationId: string,
    request: AvatarPresignBody,
  ): Promise<PresignedImage> {
    return this.imagesOf(organizationId).presign(request);
  }

  public async confirm(organization: OrganizationLogo, publicUrl: string): Promise<string> {
    const images = this.imagesOf(organization.id);
    const key = images.requireKeyOf(publicUrl);

    await images.assertUploaded(key);
    const replaced = await replaceLogo(organization, key);

    if (replaced !== null && replaced !== key) {
      await images.bestEffortDelete(replaced);
    }

    return publicUrl;
  }

  public async remove(organization: OrganizationLogo): Promise<void> {
    const replaced = await replaceLogo(organization, null);

    if (replaced !== null) {
      await this.imagesOf(organization.id).bestEffortDelete(replaced);
    }
  }

  public async deleteAllFiles(organizationId: string, logoKey: string): Promise<void> {
    const linksEndedSince = new Date(Date.now() - UPLOAD_LINK_MS);

    await this.storage.deletePublicFolder(logoFolder(organizationId));
    await repositories.organization.clearDeletedLogo(organizationId, logoKey, linksEndedSince);
  }

  private imagesOf(organizationId: string): PublicImages {
    return new PublicImages(this.storage, {
      path: logoFolder(organizationId),
      deleteReport: { stage: "logo-delete-object", organizationId },
    });
  }
}
