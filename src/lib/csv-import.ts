export type ImportedReading = {
  value_mgdl: number;
  recorded_at: string;
  source: string;
  note?: string;
};

function parseNumber(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.+-]/g, "").trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseDate(raw: string): Date | null {
  const t = raw.trim();
  if (!t) return null;
  // Libre often: 30-11-2026 15:20 or 11/30/2026 3:20 PM
  const dmy = t.match(
    /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i,
  );
  if (dmy) {
    let day = Number(dmy[1]);
    let month = Number(dmy[2]);
    let year = Number(dmy[3]);
    // If first part > 12, it's day-first; if second > 12, month-first already swapped
    if (day <= 12 && month > 12) {
      const tmp = day;
      day = month;
      month = tmp;
    } else if (month <= 12 && day <= 12) {
      // Prefer day-first for Libre UAE exports when ambiguous
    }
    if (year < 100) year += 2000;
    let hour = Number(dmy[4] || 0);
    const minute = Number(dmy[5] || 0);
    const second = Number(dmy[6] || 0);
    const ampm = (dmy[7] || "").toUpperCase();
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;
    const dt = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const iso = new Date(t);
  return Number.isNaN(iso.getTime()) ? null : iso;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

function detectSource(header: string): string {
  const h = header.toLowerCase();
  if (h.includes("libre")) return "freestyle_libre";
  if (h.includes("dexcom")) return "dexcom";
  return "csv";
}

function findColumn(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.toLowerCase());
  for (const c of candidates) {
    const i = lower.findIndex((h) => h.includes(c));
    if (i >= 0) return i;
  }
  return -1;
}

/** Parse FreeStyle Libre / Dexcom-style CSV exports into glucose readings. */
export function parseGlucoseCsv(text: string): {
  readings: ImportedReading[];
  source: string;
  skipped: number;
} {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let headerIdx = 0;
  for (let i = 0; i < Math.min(lines.length, 25); i++) {
    const lower = lines[i]!.toLowerCase();
    if (
      lower.includes("glucose") ||
      lower.includes("historic") ||
      lower.includes("scan") ||
      lower.includes("timestamp") ||
      lower.includes("device timestamp")
    ) {
      headerIdx = i;
      break;
    }
  }

  const headerLine = lines[headerIdx] || "";
  const source = detectSource(headerLine + "\n" + lines.slice(0, 5).join("\n"));
  const headers = splitCsvLine(headerLine);

  let valueIdx = findColumn(headers, [
    "historic glucose",
    "scan glucose",
    "glucose value",
    "glucose",
    "mg/dl",
    "egv",
  ]);
  let timeIdx = findColumn(headers, [
    "device timestamp",
    "timestamp",
    "time",
    "date",
    "system time",
  ]);

  // Fallback: first date-like col + first numeric col
  if (valueIdx < 0 || timeIdx < 0) {
    const sample = lines[headerIdx + 1] ? splitCsvLine(lines[headerIdx + 1]!) : [];
    if (timeIdx < 0) {
      timeIdx = sample.findIndex((c) => parseDate(c));
    }
    if (valueIdx < 0) {
      valueIdx = sample.findIndex((c, i) => {
        if (i === timeIdx) return false;
        const n = parseNumber(c);
        return n != null && n >= 20 && n <= 600;
      });
    }
  }

  const readings: ImportedReading[] = [];
  let skipped = 0;

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]!);
    if (valueIdx < 0 || timeIdx < 0) {
      skipped++;
      continue;
    }
    const value = parseNumber(cols[valueIdx] || "");
    const when = parseDate(cols[timeIdx] || "");
    if (value == null || when == null || value < 20 || value > 600) {
      skipped++;
      continue;
    }
    // Convert mmol/L if clearly in that range with decimal
    let mgdl = value;
    if (value <= 30 && String(cols[valueIdx]).includes(".")) {
      mgdl = Math.round(value * 18);
    } else {
      mgdl = Math.round(value);
    }
    readings.push({
      value_mgdl: mgdl,
      recorded_at: when.toISOString(),
      source,
      note: "استيراد CSV",
    });
  }

  // Newest first, dedupe by timestamp+value
  const seen = new Set<string>();
  const unique = readings.filter((r) => {
    const key = `${r.recorded_at}|${r.value_mgdl}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  unique.sort(
    (a, b) =>
      new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime(),
  );

  return { readings: unique.slice(0, 2000), source, skipped };
}
