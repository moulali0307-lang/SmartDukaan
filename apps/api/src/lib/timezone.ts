
export function validateTimezone(timezone: string): string {
  if (!timezone.trim()) {
    throw new Error("TIMEZONE_REQUIRED");
  }

  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timezone
    }).resolvedOptions().timeZone;
  } catch {
    throw new Error("INVALID_TIMEZONE");
  }
}

export function getBusinessDate(
  timezone: string,
  date: Date = new Date()
): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: validateTimezone(timezone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);

  const year = parts.find(p => p.type === "year")?.value;
  const month = parts.find(p => p.type === "month")?.value;
  const day = parts.find(p => p.type === "day")?.value;

  return `${year}-${month}-${day}`;
}

export function formatStoreDateTime(
  date: Date | string,
  timezone: string
): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: validateTimezone(timezone),
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(date));
}


export function addBusinessDays(
  businessDate: string,
  days: number
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) {
    throw new Error("Invalid business date");
  }

  const date = new Date(`${businessDate}T00:00:00Z`);

  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== businessDate ||
    !Number.isInteger(days)
  ) {
    throw new Error("Invalid business date or day offset");
  }

  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
}

export function getBusinessDayStart(
  businessDate: string,
  timezone: string
): Date {
  const zone = validateTimezone(timezone);
  const date = addBusinessDays(businessDate, 0);

  const target = Date.parse(`${date}T00:00:00Z`);

  let low = target - 36 * 60 * 60 * 1000;
  let high = target + 36 * 60 * 60 * 1000;

  while (low < high) {
    const mid = Math.floor((low + high) / 2);

    const localDate = getBusinessDate(
      zone,
      new Date(mid)
    );

    if (localDate < date) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }

  const result = new Date(low);

  if (getBusinessDate(zone, result) !== date) {
    throw new Error("Business date does not exist in this timezone");
  }

  return result;
}
