import { beforeEach, describe, expect, it } from "vitest";
import {
  MessageTemplateRepository,
  type MessageTemplateCreate,
} from "../../src/repositories/message-template.repository.js";
import { seedOrganization, seedProduct } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();

const EDIT = {
  channel: "direct",
  instructions: "Be brief",
  productId: "p_1",
  text: "Edited direct",
} as const;

function templates(): MessageTemplateRepository {
  return new MessageTemplateRepository(d1.client);
}

function template(data: Partial<MessageTemplateCreate> = {}): MessageTemplateCreate {
  return {
    channel: "direct",
    instructions: "",
    productId: "p_1",
    organizationId: "t_1",
    text: "First direct",
    ...data,
  };
}

beforeEach(async () => {
  await seedOrganization(d1.client, "t_1");
  await seedProduct(d1.client, "p_1", "t_1");
  await seedProduct(d1.client, "p_2", "t_1");
});

describe("MessageTemplateRepository on D1", () => {
  it("keeps the first text of a channel and adds only the missing ones", async () => {
    await templates().createMissing([template()]);
    await templates().createMissing([
      template({ text: "Second direct" }),
      template({ channel: "email", text: "First email", instructions: "Say hello" }),
      template({ productId: "p_2", text: "Other product" }),
    ]);

    await expect(templates().listByProductId("p_1")).resolves.toMatchObject([
      { ...template(), version: 1 },
      { channel: "email", text: "First email", instructions: "Say hello", version: 1 },
    ]);
  });

  it("lists the templates of all the organization's products, and of no other organization", async () => {
    await seedOrganization(d1.client, "t_2");
    await seedProduct(d1.client, "p_3", "t_2");
    await templates().createMissing([
      template(),
      template({ productId: "p_2" }),
      template({ productId: "p_3", organizationId: "t_2" }),
    ]);

    const listed = await templates().listByOrganizationId("t_1");

    expect(listed.map(({ productId }) => productId).toSorted()).toEqual(["p_1", "p_2"]);
  });

  it("creates more templates than one statement can bind", async () => {
    const products = Array.from({ length: 13 }, (_, index) => `p_many_${String(index)}`);

    for (const id of products) {
      await seedProduct(d1.client, id, "t_1");
    }

    await templates().createMissing(products.map((productId) => template({ productId })));

    await expect(d1.client.messageTemplate.count()).resolves.toBe(13);
  });

  it("changes a template only from the version the caller read, one version at a time", async () => {
    await templates().createMissing([
      template(),
      template({ channel: "email", text: "First email" }),
      template({ productId: "p_2", text: "Other product" }),
    ]);

    await expect(templates().updateIfVersion({ ...EDIT, version: 1 })).resolves.toBe(true);
    await expect(
      templates().updateIfVersion({ ...EDIT, text: "From an old version", version: 1 }),
    ).resolves.toBe(false);

    await expect(templates().listByProductId("p_1")).resolves.toMatchObject([
      { ...EDIT, version: 2 },
      { text: "First email", version: 1 },
    ]);
    await expect(templates().listByProductId("p_2")).resolves.toMatchObject([
      { text: "Other product", version: 1 },
    ]);
  });
});
