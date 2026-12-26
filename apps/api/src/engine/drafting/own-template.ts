import { MessageMode, type MessageTemplate, type Product, repositories } from "@huglead/db";

export interface OwnTemplate {
  product: Pick<Product, "name" | "url">;
  senderName: string | null;
  subject: string | null;
  text: string;
}

export function savedTemplateText(
  templates: ReadonlyArray<Pick<MessageTemplate, "fixedText">>,
): string | null {
  return templates.find(({ fixedText }) => fixedText !== null)?.fixedText ?? null;
}

export function savedTemplateSubject(
  templates: ReadonlyArray<Pick<MessageTemplate, "fixedSubject">>,
): string | null {
  return templates.find(({ fixedSubject }) => fixedSubject !== null)?.fixedSubject ?? null;
}

export function usesOwnTemplate(
  { messageMode }: Pick<Product, "messageMode">,
  templates: ReadonlyArray<Pick<MessageTemplate, "fixedText">>,
): boolean {
  return messageMode === MessageMode.template && savedTemplateText(templates) !== null;
}

export async function senderNameOf(organizationId: string): Promise<string | null> {
  const owner = await repositories.organizationMember.findOwnerWithUser(organizationId);
  return owner?.user.name ?? null;
}

export async function ownTemplateOf(product: Product | null): Promise<OwnTemplate | null> {
  if (product?.messageMode !== MessageMode.template) {
    return null;
  }

  const [templates, senderName] = await Promise.all([
    repositories.messageTemplate.listByProductId(product.id),
    senderNameOf(product.organizationId),
  ]);
  const text = savedTemplateText(templates);

  return text === null
    ? null
    : { product, senderName, subject: savedTemplateSubject(templates), text };
}
