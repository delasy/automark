const formatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const formatterCache = new Map<string, Intl.NumberFormat | null>();

function getFormatter(
  currency: string,
  useMinorUnits: boolean,
  adaptivePrecision: boolean,
): Intl.NumberFormat | null {
  const precisionKey = adaptivePrecision ? "adaptive" : useMinorUnits ? "minor" : "major";
  const key = `${currency}:${precisionKey}`;
  const cached = formatterCache.get(key);

  if (cached !== undefined) {
    return cached;
  }

  let formatter: Intl.NumberFormat | null;

  try {
    formatter = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      ...(adaptivePrecision
        ? { minimumFractionDigits: 2, maximumFractionDigits: 6 }
        : useMinorUnits
          ? {}
          : { maximumFractionDigits: 0 }),
    });
  } catch {
    formatter = null;
  }

  formatterCache.set(key, formatter);
  return formatter;
}

interface FormatCurrencyOptions {
  adaptivePrecision?: boolean;
  currency?: string;
  minorUnits?: boolean;
}

export function formatCurrency(value: number, options?: FormatCurrencyOptions): string {
  if (options === undefined) {
    return formatter.format(value);
  }

  const currency = options.currency ?? "USD";
  const useMinorUnits = options.minorUnits ?? false;
  const adaptivePrecision = options.adaptivePrecision ?? false;
  const amount = useMinorUnits ? value / 100 : value;
  const cached = getFormatter(currency, useMinorUnits, adaptivePrecision);

  if (cached === null) {
    if (adaptivePrecision) {
      return `${amount} ${currency}`;
    }

    return useMinorUnits ? `${amount.toFixed(2)} ${currency}` : `${Math.round(amount)} ${currency}`;
  }

  return cached.format(amount);
}
