import { time } from "../constants/time.constant.js";

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function createFormatters(timeZone: string | undefined) {
  return {
    date: new Intl.DateTimeFormat("en-CA", { timeZone }),
    long: new Intl.DateTimeFormat("en-US", { timeZone, dateStyle: "long" }),
    time: new Intl.DateTimeFormat("en-CA", { timeZone, hour: "2-digit", minute: "2-digit" }),
    datetime: new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }),
    clock: new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }),
    dayClock: new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }),
    calendarThisYear: new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
    }),
    calendarOtherYear: new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "short",
      day: "numeric",
    }),
    year: new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric" }),
    exact: new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
  };
}

const localFormatters = createFormatters(undefined);
const utcFormatters = createFormatters("UTC");

export type DatetimeStyle = "date" | "long" | "time" | "datetime" | "clock" | "dayClock";

function formattersFor(value: string | number): ReturnType<typeof createFormatters> {
  const isDateOnly = typeof value === "string" && DATE_ONLY_PATTERN.test(value);
  return isDateOnly ? utcFormatters : localFormatters;
}

export function formatDatetime(value: string | number, style: DatetimeStyle = "date"): string {
  return formattersFor(value)[style].format(new Date(value));
}

function validDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatCalendarDate(value: string, now: number): string {
  const date = validDate(value);

  if (date === null) {
    return "—";
  }

  const formatters = formattersFor(value);
  const sameYear = formatters.year.format(date) === formatters.year.format(now);

  return (sameYear ? formatters.calendarThisYear : formatters.calendarOtherYear).format(date);
}

export function formatExactDatetime(value: string): string {
  const date = validDate(value);

  if (date === null) {
    return "—";
  }

  return formattersFor(value).exact.format(date).replaceAll("\u202f", " ");
}

type RelativeUnit = "underMinute" | "minute" | "hour" | "day";

interface RelativeDistance {
  unit: RelativeUnit;
  value: number;
}

interface RelativeTimeLabels {
  underMinute: string;
  minute: (value: number) => string;
  hour: (value: number) => string;
  day: (value: number) => string;
}

function relativeDistance(distance: number): RelativeDistance {
  if (distance < time.ONE_MINUTE) {
    return { unit: "underMinute", value: 0 };
  }

  if (distance < time.ONE_HOUR) {
    return { unit: "minute", value: Math.floor(distance / time.ONE_MINUTE) };
  }

  if (distance < time.ONE_DAY) {
    return { unit: "hour", value: Math.floor(distance / time.ONE_HOUR) };
  }

  return { unit: "day", value: Math.floor(distance / time.ONE_DAY) };
}

function formatDistance(distance: number, labels: RelativeTimeLabels): string {
  const { unit, value } = relativeDistance(distance);
  return unit === "underMinute" ? labels.underMinute : labels[unit](value);
}

function offsetFromNow(iso: string, now: number): number | null {
  const ts = new Date(iso).getTime();
  return Number.isNaN(ts) ? null : ts - now;
}

const RELATIVE_DATE_LABELS: RelativeTimeLabels = {
  underMinute: "less than a minute",
  minute: (minutes) => `${minutes} min`,
  hour: (hours) => `${hours} hr`,
  day: (days) => (days === 1 ? "1 day" : `${days} days`),
};

export function formatRelativeDate(iso: string, now: number): string {
  const offset = offsetFromNow(iso, now);

  if (offset === null) {
    return "—";
  }

  const distance = Math.abs(offset);

  if (distance >= time.THIRTY_DAYS) {
    return formatCalendarDate(iso, now);
  }

  if (offset <= 0 && distance < time.ONE_MINUTE) {
    return "just now";
  }

  const amount = formatDistance(distance, RELATIVE_DATE_LABELS);
  return offset > 0 ? `in ${amount}` : `${amount} ago`;
}

function formatElapsed(iso: string, now: number, labels: RelativeTimeLabels): string {
  const offset = offsetFromNow(iso, now);
  return offset === null ? "—" : formatDistance(Math.max(0, -offset), labels);
}

export function formatRelativeTimeShort(iso: string, now: number): string {
  return formatElapsed(iso, now, {
    underMinute: "<1m",
    minute: (minutes) => `${minutes}m`,
    hour: (hours) => `${hours}h`,
    day: (days) => `${days}d`,
  });
}
