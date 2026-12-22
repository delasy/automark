import * as z from "zod";

export type KeyedObjectShape<K extends string, V extends z.ZodType> = { [P in K]: V };

export function keyedObjectSchema<const K extends string, V extends z.ZodType>(
  keys: readonly K[],
  value: V,
): z.ZodObject<KeyedObjectShape<K, V>> {
  const shape: Partial<KeyedObjectShape<K, V>> = {};

  for (const key of keys) {
    shape[key] = value;
  }

  return z.object(shape as KeyedObjectShape<K, V>);
}
