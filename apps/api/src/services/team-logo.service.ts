import { repositories, type Team } from "@huglead/db";
import type { AvatarPresignBody } from "@huglead/shared/validators";
import { PublicImages, type PresignedImage } from "./public-images.service.js";
import type { StorageService } from "./storage.service.js";

export type TeamLogo = Pick<Team, "id" | "logoKey">;

export class TeamLogoService {
  public constructor(private readonly storage: StorageService) {}

  public async presign(teamId: string, request: AvatarPresignBody): Promise<PresignedImage> {
    return this.imagesOf(teamId).presign(request);
  }

  public async confirm({ id, logoKey }: TeamLogo, publicUrl: string): Promise<string> {
    const images = this.imagesOf(id);
    const key = images.requireKeyOf(publicUrl);

    await images.assertUploaded(key);
    await repositories.team.update(id, { logoKey: key });

    if (logoKey !== null && logoKey !== key) {
      await images.bestEffortDelete(logoKey);
    }

    return publicUrl;
  }

  public async remove({ id, logoKey }: TeamLogo): Promise<void> {
    if (logoKey === null) {
      return;
    }

    await repositories.team.update(id, { logoKey: null });
    await this.imagesOf(id).bestEffortDelete(logoKey);
  }

  private imagesOf(teamId: string): PublicImages {
    return new PublicImages(this.storage, {
      path: `logos/${teamId}`,
      deleteReport: { stage: "logo-delete-object", teamId },
    });
  }
}
