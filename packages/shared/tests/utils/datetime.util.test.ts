import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { time } from "../../src/constants/time.constant.js";
import {
  type DatetimeStyle,
  formatCalendarDate,
  formatDatetime,
  formatExactDatetime,
  formatRelativeDate,
  formatRelativeTimeShort,
} from "../../src/utils/datetime.util.js";

const MONTH_ABBREVIATIONS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const instant = fc.date({
  max: new Date("2099-12-31T23:59:59.999Z"),
  min: new Date("1971-01-01T00:00:00.000Z"),
  noInvalidDate: true,
});

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function localRendering(value: Date): Record<DatetimeStyle, string> {
  const hours = value.getHours();
  const minutes = pad(value.getMinutes());
  const date = `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  const twelveHour = `${pad(hours % 12 || 12)}:${minutes} ${hours < 12 ? "a.m." : "p.m."}`;
  const clock = `${pad(hours)}:${minutes}`;

  return {
    clock,
    date,
    datetime: `${date}, ${twelveHour}`,
    dayClock: `${MONTH_ABBREVIATIONS[value.getMonth()]} ${value.getDate()}, ${clock}`,
    long: `${MONTH_NAMES[value.getMonth()]} ${value.getDate()}, ${value.getFullYear()}`,
    medium: `${MONTH_ABBREVIATIONS[value.getMonth()]} ${value.getDate()}, ${value.getFullYear()}`,
    time: twelveHour,
  };
}

describe("formatDatetime", () => {
  it("renders any instant's local fields zero-padded in every style, from an ISO string or a timestamp", () => {
    fc.assert(
      fc.property(instant, (value) => {
        const expected = localRendering(value);

        expect(formatDatetime(value.toISOString())).toBe(expected.date);
        expect(formatDatetime(value.getTime())).toBe(expected.date);
        for (const style of [
          "date",
          "long",
          "medium",
          "time",
          "datetime",
          "clock",
          "dayClock",
        ] as const) {
          expect(formatDatetime(value.toISOString(), style)).toBe(expected[style]);
        }
      }),
    );
  });
});

const BEHIND_UTC = "America/Los_Angeles";
const AHEAD_OF_UTC = "Pacific/Kiritimati";

async function loadInTimeZone(timeZone: string) {
  vi.stubEnv("TZ", timeZone);
  vi.resetModules();

  return import("../../src/utils/datetime.util.js");
}

describe("formatDatetime (date-only input)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("renders any bare YYYY-MM-DD date unchanged behind and ahead of UTC", async () => {
    const behind = await loadInTimeZone(BEHIND_UTC);
    const ahead = await loadInTimeZone(AHEAD_OF_UTC);

    fc.assert(
      fc.property(instant, (value) => {
        const bareDate = value.toISOString().slice(0, 10);

        expect(behind.formatDatetime(bareDate)).toBe(bareDate);
        expect(ahead.formatDatetime(bareDate)).toBe(bareDate);
      }),
    );
  });

  it("renders a bare YYYY-MM-DD date at UTC midnight for the datetime style", async () => {
    const utils = await loadInTimeZone(BEHIND_UTC);
    expect(utils.formatDatetime("2026-07-30", "datetime")).toBe("2026-07-30, 12:00 a.m.");
  });

  it("spells out a bare YYYY-MM-DD date's own day for the long style behind and ahead of UTC", async () => {
    const behind = await loadInTimeZone(BEHIND_UTC);
    const ahead = await loadInTimeZone(AHEAD_OF_UTC);

    expect(behind.formatDatetime("2026-12-01", "long")).toBe("December 1, 2026");
    expect(ahead.formatDatetime("2026-12-31", "long")).toBe("December 31, 2026");
  });

  it("still formats a timestamp that carries a time in the local timezone", async () => {
    const utils = await loadInTimeZone(BEHIND_UTC);
    expect(utils.formatDatetime("2026-07-30T02:00:00.000Z")).toBe("2026-07-29");
  });
});

function calendarText(month: number, day: number, year: number | null): string {
  const monthDay = `${MONTH_ABBREVIATIONS[month]} ${day}`;
  return year === null ? monthDay : `${monthDay}, ${year}`;
}

describe("formatCalendarDate", () => {
  it("reads any instant as its local month and day, adding the year only outside the current year", () => {
    fc.assert(
      fc.property(
        instant,
        fc.integer({ min: -3, max: 3 }),
        fc.integer({ min: 0, max: 11 }),
        (value, yearShift, nowMonth) => {
          const year = value.getFullYear();
          const now = new Date(year + yearShift, nowMonth, 15, 12).getTime();
          const expected = calendarText(
            value.getMonth(),
            value.getDate(),
            yearShift === 0 ? null : year,
          );

          expect(formatCalendarDate(value.toISOString(), now)).toBe(expected);
        },
      ),
    );
  });

  it("returns an em dash for an unparseable date", () => {
    expect(formatCalendarDate("not-a-date", Date.UTC(2026, 11, 6))).toBe("—");
  });
});

describe("formatExactDatetime", () => {
  it("reads any instant as its local date and 12-hour time, with a plain space before AM or PM", () => {
    fc.assert(
      fc.property(instant, (value) => {
        const hours = value.getHours();
        const expected =
          `${MONTH_ABBREVIATIONS[value.getMonth()]} ${value.getDate()}, ${value.getFullYear()}, ` +
          `${hours % 12 || 12}:${pad(value.getMinutes())} ${hours < 12 ? "AM" : "PM"}`;

        expect(formatExactDatetime(value.toISOString())).toBe(expected);
      }),
    );
  });

  it("returns an em dash for an unparseable date", () => {
    expect(formatExactDatetime("not-a-date")).toBe("—");
  });
});

describe("formatCalendarDate and formatExactDatetime (date-only input)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("reads any bare YYYY-MM-DD date as that calendar day behind and ahead of UTC", async () => {
    const zones = [await loadInTimeZone(BEHIND_UTC), await loadInTimeZone(AHEAD_OF_UTC)];

    fc.assert(
      fc.property(instant, fc.boolean(), (value, sameYear) => {
        const bareDate = value.toISOString().slice(0, 10);
        const year = value.getUTCFullYear();
        const now = Date.UTC(sameYear ? year : year + 1, 6, 1, 12);
        const expected = calendarText(
          value.getUTCMonth(),
          value.getUTCDate(),
          sameYear ? null : year,
        );

        for (const utils of zones) {
          expect(utils.formatCalendarDate(bareDate, now)).toBe(expected);
        }
      }),
    );
  });

  it("reads a bare YYYY-MM-DD date's exact time as midnight of that day", async () => {
    const behind = await loadInTimeZone(BEHIND_UTC);
    const ahead = await loadInTimeZone(AHEAD_OF_UTC);

    expect(behind.formatExactDatetime("2026-12-07")).toBe("Dec 7, 2026, 12:00 AM");
    expect(ahead.formatExactDatetime("2026-12-07")).toBe("Dec 7, 2026, 12:00 AM");
  });
});

describe("formatRelativeDate", () => {
  const now = new Date(2026, 5, 15, 12, 0, 0).getTime();

  function at(offset: number): string {
    return formatRelativeDate(new Date(now + offset).toISOString(), now);
  }

  function relativeAt(nowMs: number, offset: number): string {
    return formatRelativeDate(new Date(nowMs + offset).toISOString(), nowMs);
  }

  const UNIT_ORDER: Record<string, number> = { min: 1, hr: 2, day: 3, days: 3 };

  function distanceScore(text: string): number {
    if (text === "just now" || text === "in less than a minute") {
      return 0;
    }

    const relative = /^(?:in )?(\d+) (min|hr|days?)(?: ago)?$/.exec(text);

    if (relative !== null) {
      return (UNIT_ORDER[relative[2] ?? ""] ?? Number.NaN) * 1000 + Number(relative[1]);
    }

    if (/^[A-Z][a-z]{2} \d{1,2}(?:, \d{4})?$/.test(text)) {
      return 4000;
    }

    throw new Error(`unexpected relative text: ${text}`);
  }

  it("returns an em dash for an unparseable ISO string", () => {
    expect(formatRelativeDate("not-a-date", now)).toBe("—");
  });

  it("reads under a minute away as 'just now' in the past and 'in less than a minute' in the future", () => {
    expect(at(0)).toBe("just now");
    expect(at(-(time.ONE_MINUTE - 1))).toBe("just now");
    expect(at(1)).toBe("in less than a minute");
    expect(at(time.ONE_MINUTE - 1)).toBe("in less than a minute");
  });

  it("counts whole minutes from one minute up to an hour", () => {
    expect(at(-time.ONE_MINUTE)).toBe("1 min ago");
    expect(at(-10 * time.ONE_MINUTE)).toBe("10 min ago");
    expect(at(10 * time.ONE_MINUTE)).toBe("in 10 min");
    expect(at(time.ONE_HOUR - 1)).toBe("in 59 min");
  });

  it("counts whole hours from one hour up to a day", () => {
    expect(at(-time.ONE_HOUR)).toBe("1 hr ago");
    expect(at(3 * time.ONE_HOUR)).toBe("in 3 hr");
    expect(at(-(time.ONE_DAY - 1))).toBe("23 hr ago");
  });

  it("counts whole days from one day up to 30 days, in the singular for one day", () => {
    expect(at(-time.ONE_DAY)).toBe("1 day ago");
    expect(at(time.ONE_DAY)).toBe("in 1 day");
    expect(at(-2 * time.ONE_DAY)).toBe("2 days ago");
    expect(at(2 * time.ONE_DAY)).toBe("in 2 days");
    expect(at(30 * time.ONE_DAY - 1)).toBe("in 29 days");
  });

  it("reads 30 days or more away, past or future, as the calendar date", () => {
    fc.assert(
      fc.property(
        instant,
        fc.integer({ min: 30 * time.ONE_DAY, max: 3650 * time.ONE_DAY }),
        fc.constantFrom(-1, 1),
        (value, distance, direction) => {
          const nowMs = value.getTime();
          const iso = new Date(nowMs + direction * distance).toISOString();

          expect(formatRelativeDate(iso, nowMs)).toBe(formatCalendarDate(iso, nowMs));
        },
      ),
    );
  });

  it("Invariant: reads a past and a future offset under 30 days as '<x> ago' and 'in <x>' with the same <x>", () => {
    fc.assert(
      fc.property(
        instant,
        fc.integer({ min: time.ONE_MINUTE, max: 30 * time.ONE_DAY - 1 }),
        (value, distance) => {
          const nowMs = value.getTime();
          const past = relativeAt(nowMs, -distance);

          expect(past).toMatch(/^\d+ (?:min|hr|days?) ago$/);
          expect(relativeAt(nowMs, distance)).toBe(`in ${past.slice(0, -" ago".length)}`);
        },
      ),
    );
  });

  it("Invariant: a time further from now never reads as closer, and the unit only steps up from min to hr to day to the calendar date", () => {
    fc.assert(
      fc.property(
        instant,
        fc.integer({ min: 0, max: 60 * time.ONE_DAY }),
        fc.integer({ min: 0, max: 60 * time.ONE_DAY }),
        fc.constantFrom(-1, 1),
        (value, a, b, direction) => {
          const nowMs = value.getTime();
          const near = distanceScore(relativeAt(nowMs, direction * Math.min(a, b)));
          const far = distanceScore(relativeAt(nowMs, direction * Math.max(a, b)));

          expect(far).toBeGreaterThanOrEqual(near);
        },
      ),
    );
  });
});

describe("formatRelativeTimeShort", () => {
  const now = new Date(2024, 5, 15, 12, 0, 0).getTime();

  it("returns an em dash for an unparseable ISO string", () => {
    expect(formatRelativeTimeShort("not-a-date", now)).toBe("—");
  });

  it("returns '<1m' for a timestamp less than a minute ago, short enough for a narrow time column", () => {
    const iso = new Date(now - 30 * time.ONE_SECOND).toISOString();
    expect(formatRelativeTimeShort(iso, now)).toBe("<1m");
  });

  it("formats minutes compactly for a timestamp under an hour ago", () => {
    const iso = new Date(now - 5 * time.ONE_MINUTE).toISOString();
    expect(formatRelativeTimeShort(iso, now)).toBe("5m");
  });

  it("formats hours compactly for a timestamp under a day ago", () => {
    const iso = new Date(now - 3 * time.ONE_HOUR).toISOString();
    expect(formatRelativeTimeShort(iso, now)).toBe("3h");
  });

  it("formats days compactly for a timestamp a day or more ago", () => {
    const iso = new Date(now - 4 * time.ONE_DAY).toISOString();
    expect(formatRelativeTimeShort(iso, now)).toBe("4d");
  });
});
