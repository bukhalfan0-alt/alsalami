export const DEFAULT_TZ = "Asia/Dubai";

const dayFormatter = new Intl.DateTimeFormat("ar-AE", {
  timeZone: DEFAULT_TZ,
  weekday: "long",
});

const dateFormatter = new Intl.DateTimeFormat("ar-AE", {
  timeZone: DEFAULT_TZ,
  day: "numeric",
  month: "long",
  year: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("ar-AE", {
  timeZone: DEFAULT_TZ,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});

const shortFormatter = new Intl.DateTimeFormat("ar-AE", {
  timeZone: DEFAULT_TZ,
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

export function nowParts(date = new Date()) {
  return {
    day: dayFormatter.format(date),
    date: dateFormatter.format(date),
    time: timeFormatter.format(date),
    iso: date.toISOString(),
  };
}

export function formatAppointment(iso: string) {
  return shortFormatter.format(new Date(iso));
}

export function greetingForHour(date = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: DEFAULT_TZ,
      hour: "numeric",
      hour12: false,
    }).format(date),
  );
  if (hour < 5) return "ليلة هادئة";
  if (hour < 12) return "صباح الخير";
  if (hour < 17) return "مساء النور";
  if (hour < 21) return "مساء الخير";
  return "تصبح على خير";
}
