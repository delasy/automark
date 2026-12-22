import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { storageKeys } from "../../src/constants/storage-keys.constant.js";

type KeyBuilder = (...args: string[]) => string;

const builders: [string, KeyBuilder][] = Object.entries(storageKeys).flatMap(([name, value]) =>
  typeof value === "function" ? [[name, value]] : [],
);

const literalSegments = [
  ...new Set(
    builders.flatMap(([, build]) => build(...Array<string>(build.length).fill("")).split(":")),
  ),
].filter((segment) => segment.length > 0);

const idArgument = fc.oneof(
  fc.string({ minLength: 1 }).filter((value) => !value.includes(":")),
  fc.constantFrom(...literalSegments),
);

const builtKey = fc
  .constantFrom(...builders)
  .chain(([name, build]) =>
    fc
      .array(idArgument, { minLength: build.length, maxLength: build.length })
      .map((args) => ({ name, args, key: build(...args) })),
  );

describe("storageKeys", () => {
  it("gives every builder its own key for the same ids", () => {
    fc.assert(
      fc.property(fc.array(idArgument, { minLength: 3, maxLength: 3 }), (args) => {
        const keys = builders.map(([, build]) => build(...args.slice(0, build.length)));

        expect(new Set(keys).size).toBe(builders.length);
      }),
    );
  });

  it("gives every builder and argument list its own key when ids hold no colon", () => {
    fc.assert(
      fc.property(builtKey, builtKey, (a, b) => {
        const sameInput = a.name === b.name && a.args.join("\u0000") === b.args.join("\u0000");

        expect(a.key === b.key).toBe(sameInput);
      }),
    );
  });

  it("puts every key under a namespace fixed per builder, followed by its ids in order", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...builders),
        fc.array(idArgument, { minLength: 3, maxLength: 3 }),
        fc.array(idArgument, { minLength: 3, maxLength: 3 }),
        ([, build], first, second) => {
          const firstArgs = first.slice(0, build.length);
          const secondArgs = second.slice(0, build.length);
          const namespaceOf = (key: string, args: string[]) =>
            key.slice(0, key.length - `:${args.join(":")}`.length);

          const firstKey = build(...firstArgs);

          expect(firstKey.endsWith(`:${firstArgs.join(":")}`)).toBe(true);
          expect(namespaceOf(firstKey, firstArgs)).toBe(
            namespaceOf(build(...secondArgs), secondArgs),
          );
        },
      ),
    );
  });

  it("keeps every key out of the rate limiter's namespace", () => {
    fc.assert(
      fc.property(builtKey, ({ key }) => {
        expect(key.startsWith(storageKeys.rateLimitPrefix)).toBe(false);
      }),
    );
  });
});
