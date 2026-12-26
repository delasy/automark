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

const OWN = { fixedSubject: "A question", fixedText: "Hi there" };

const OTHER: MessageTemplateCreate = {
  channel: "direct",
  instructions: "",
  productId: "p_2",
  organizationId: "t_2",
  text: "Other product",
};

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
  await seedOrganization(d1.client, "t_2");
  await seedProduct(d1.client, "p_2", "t_2");
});

describe("MessageTemplateRepository on D1", () => {
  it("keeps the first text of a channel and adds only the missing ones", async () => {
    await templates().createMissing([template()]);
    await templates().createMissing([
      template({ text: "Second direct" }),
      template({ channel: "email", text: "First email", instructions: "Say hello" }),
      OTHER,
    ]);

    await expect(templates().listByProductId("p_1")).resolves.toMatchObject([
      { ...template(), version: 1 },
      { channel: "email", text: "First email", instructions: "Say hello", version: 1 },
    ]);
  });

  it("lists the templates of an organization, and of no other", async () => {
    await templates().createMissing([template(), OTHER]);

    await expect(templates().listByOrganizationId("t_1")).resolves.toMatchObject([template()]);
  });

  it("saves the founder's text for every channel of one product, without a new version", async () => {
    await expect(templates().saveFixedText("p_1", OWN)).resolves.toBe(false);
    await templates().createMissing([template(), template({ channel: "email" }), OTHER]);

    await expect(templates().saveFixedText("p_1", OWN)).resolves.toBe(true);

    await expect(templates().listByProductId("p_1")).resolves.toMatchObject([
      { channel: "direct", ...OWN, version: 1 },
      { channel: "email", ...OWN, version: 1 },
    ]);
    await expect(templates().listByProductId("p_2")).resolves.toMatchObject([{ fixedText: null }]);
  });

  it("deletes the templates of one product only, and none with the founder's own text", async () => {
    await templates().createMissing([template(), OTHER]);

    await templates().deleteWithoutFixedText("p_1");

    await expect(templates().listByProductId("p_1")).resolves.toEqual([]);
    await expect(templates().listByProductId("p_2")).resolves.toHaveLength(1);

    await templates().saveFixedText("p_2", OWN);
    await templates().deleteWithoutFixedText("p_2");
    await expect(templates().listByProductId("p_2")).resolves.toHaveLength(1);
  });

  it("creates more templates than one statement can bind", async () => {
    const many = Array.from({ length: 13 }, (_, index) => ({
      organizationId: `t_many_${String(index)}`,
      productId: `p_many_${String(index)}`,
    }));

    for (const { organizationId, productId } of many) {
      await seedOrganization(d1.client, organizationId);
      await seedProduct(d1.client, productId, organizationId);
    }

    await templates().createMissing(many.map((owner) => template(owner)));

    await expect(d1.client.messageTemplate.count()).resolves.toBe(13);
  });

  it("changes a template only from the version the caller read, one version at a time", async () => {
    await templates().createMissing([
      template(),
      template({ channel: "email", text: "First email" }),
      OTHER,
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
