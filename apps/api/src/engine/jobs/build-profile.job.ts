import { MessageChannel, type Product, repositories } from "@huglead/db";
import type { EngineMessageOf } from "../messages.js";
import { lookUpCompetitors } from "../profile/competitors.js";
import { templateOrDefault } from "../profile/message-templates.js";
import { readSite } from "../profile/read-site.js";
import { writeProfile } from "../profile/write-profile.js";

async function buildProfile(product: Product): Promise<boolean> {
  const { description, id: productId, teamId } = product;
  const pageText = await readSite(product);

  if (pageText === null && description === null) {
    return false;
  }

  const profile = await writeProfile(product, pageText);

  if (profile === null) {
    return false;
  }

  const { competitors: proposed, templates, ...fields } = profile;
  const competitors = await lookUpCompetitors(proposed, product);

  await repositories.messageTemplate.createMissing(
    Object.values(MessageChannel).map((channel) => ({
      ...templateOrDefault(channel, templates[channel]),
      channel,
      productId,
      teamId,
    })),
  );
  await repositories.product.update(productId, { ...fields, competitors, exclusions: [] });

  return true;
}

export async function buildProfileJob({
  productId,
}: EngineMessageOf<"profile.build">): Promise<void> {
  const product = await repositories.product.findById(productId);

  if (product?.status !== "building") {
    return;
  }

  const written = product.offer !== "" || (await buildProfile(product));
  await repositories.product.update(productId, { status: written ? "ready" : "needs_description" });
}
