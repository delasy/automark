import { repositories, type Organization } from "@huglead/db";
import type { AvatarPresignBody } from "@huglead/shared/validators";
import { PublicImages, type PresignedImage } from "./public-images.service.js";
import type { StorageService } from "./storage.service.js";

export type OrganizationLogo = Pick<Organization, "id" | "logoKey">;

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

  public async confirm({ id, logoKey }: OrganizationLogo, publicUrl: string): Promise<string> {
    const images = this.imagesOf(id);
    const key = images.requireKeyOf(publicUrl);

    await images.assertUploaded(key);
    await repositories.organization.update(id, { logoKey: key });

    if (logoKey !== null && logoKey !== key) {
      await images.bestEffortDelete(logoKey);
    }

    return publicUrl;
  }

  public async remove({ id, logoKey }: OrganizationLogo): Promise<void> {
    if (logoKey === null) {
      return;
    }

    await repositories.organization.update(id, { logoKey: null });
    await this.imagesOf(id).bestEffortDelete(logoKey);
  }

  public async deleteAllFiles(organizationId: string, logoKey: string): Promise<void> {
    await this.storage.deletePublicFolder(logoFolder(organizationId));
    await repositories.organization.clearDeletedLogo(organizationId, logoKey);
  }

  private imagesOf(organizationId: string): PublicImages {
    return new PublicImages(this.storage, {
      path: logoFolder(organizationId),
      deleteReport: { stage: "logo-delete-object", organizationId },
    });
  }
}
