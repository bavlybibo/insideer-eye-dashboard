const countFormatter = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 2,
});

const utcDateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

const utcDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatCount(value: number) {
  return countFormatter.format(value);
}

export function formatUtcDateTime(value: string | number | Date) {
  return utcDateTimeFormatter.format(new Date(value));
}

export function formatUtcDate(value: string | number | Date) {
  return utcDateFormatter.format(new Date(value));
}
