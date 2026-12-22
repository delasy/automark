import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { AccountRepository } from "../../src/repositories/account.repository.js";
import { seedUser } from "../helpers/d1-fixtures.js";
import { useScratchPrisma } from "../helpers/scratch-d1.js";

const d1 = useScratchPrisma();
const PROPERTY_TIMEOUT_MS = 90_000;
const GOOGLE = "google";
const CREDENTIAL = "credential";
const EXPIRES_AT = new Date("2026-12-01T00:00:00.000Z");

const NO_TOKENS = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
};

const PRIOR_TOKENS = fc.option(
  fc.record({
    accessToken: fc.string({ minLength: 1 }),
    refreshToken: fc.option(fc.string({ minLength: 1 }), { nil: null }),
    idToken: fc.option(fc.string({ minLength: 1 }), { nil: null }),
  }),
  { nil: undefined },
);

const USERS_PER_RUN = 3;

const ACCOUNT_ROW = fc.record({
  user: fc.nat({ max: USERS_PER_RUN - 1 }),
  providerId: fc.constantFrom(CREDENTIAL, GOOGLE),
});

function accounts(): AccountRepository {
  return new AccountRepository(d1.client);
}

async function seedAccount(id: string, userId: string, providerId: string): Promise<void> {
  await d1.client.account.create({
    data: { id, accountId: `${providerId}_${id}`, providerId, userId },
  });
}

describe("AccountRepository.linkWithoutTokens on D1", () => {
  it(
    "leaves one tokenless row on the user however often the provider account is linked",
    async () => {
      let run = 0;

      await fc.assert(
        fc.asyncProperty(PRIOR_TOKENS, fc.integer({ min: 1, max: 4 }), async (prior, links) => {
          run += 1;
          const userId = `u_link_${String(run)}`;
          const accountId = `google_${String(run)}`;
          await seedUser(d1.client, userId);

          if (prior !== undefined) {
            await d1.client.account.create({
              data: {
                id: `prior_${String(run)}`,
                accountId,
                providerId: GOOGLE,
                userId,
                ...prior,
                accessTokenExpiresAt: EXPIRES_AT,
                refreshTokenExpiresAt: EXPIRES_AT,
              },
            });
          }

          for (let link = 0; link < links; link += 1) {
            const linked = await accounts().linkWithoutTokens({
              id: `link_${String(run)}_${String(link)}`,
              accountId,
              providerId: GOOGLE,
              userId,
            });

            expect(linked).toMatchObject({ accountId, providerId: GOOGLE, userId, ...NO_TOKENS });
          }

          expect(await d1.client.account.findMany({ where: { userId } })).toEqual([
            expect.objectContaining({ accountId, providerId: GOOGLE, ...NO_TOKENS }),
          ]);
        }),
        { numRuns: 20 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );
});

describe("AccountRepository.deleteForUserByProvider on D1", () => {
  it(
    "deletes only that user's rows for the provider, returns how many, and then finds none",
    async () => {
      let run = 0;

      await fc.assert(
        fc.asyncProperty(
          fc.array(ACCOUNT_ROW, { maxLength: 8 }),
          ACCOUNT_ROW,
          async (rows, target) => {
            run += 1;
            const runPrefix = `del_${String(run)}`;
            const userOf = (user: number): string => `u_${runPrefix}_${String(user)}`;
            const userIds = Array.from({ length: USERS_PER_RUN }, (_, user) => userOf(user));
            const seeded = rows.map((row, index) => ({
              id: `a_${runPrefix}_${String(index)}`,
              userId: userOf(row.user),
              providerId: row.providerId,
            }));
            const targetUserId = userOf(target.user);
            const matching = seeded.filter(
              (account) =>
                account.userId === targetUserId && account.providerId === target.providerId,
            );
            const kept = seeded.filter((account) => !matching.includes(account));

            for (const userId of userIds) {
              await seedUser(d1.client, userId);
            }

            for (const account of seeded) {
              await seedAccount(account.id, account.userId, account.providerId);
            }

            await expect(
              accounts().deleteForUserByProvider(targetUserId, target.providerId),
            ).resolves.toBe(matching.length);
            await expect(
              accounts().deleteForUserByProvider(targetUserId, target.providerId),
            ).resolves.toBe(0);

            const left = await d1.client.account.findMany({
              where: { userId: { in: userIds } },
              select: { id: true },
            });
            expect(left.map(({ id }) => id).toSorted()).toEqual(
              kept.map(({ id }) => id).toSorted(),
            );
          },
        ),
        { numRuns: 20 },
      );
    },
    PROPERTY_TIMEOUT_MS,
  );
});
