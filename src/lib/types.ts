export type Patient = {
  id: string;
  owner_id: string;
  name: string;
  birth_year: number | null;
  relation: string;
  mode: "adult" | "kids";
  avatar: string;
  target_low: number;
  target_high: number;
  created_at: string;
};

export type Reading = {
  id: string;
  owner_id: string;
  patient_id: string;
  value_mgdl: number;
  source: string;
  note: string | null;
  recorded_at: string;
};

export type Meal = {
  id: string;
  owner_id: string;
  patient_id: string;
  title: string;
  carbs_g: number | null;
  calories: number | null;
  note: string | null;
  recorded_at: string;
};

export type Activity = {
  id: string;
  owner_id: string;
  patient_id: string;
  kind: string;
  value: number | null;
  unit: string | null;
  note: string | null;
  recorded_at: string;
};

export type Lab = {
  id: string;
  owner_id: string;
  patient_id: string;
  test_name: string;
  value: string;
  unit: string | null;
  recorded_at: string;
};

export type Trend = "up" | "down" | "stable" | "unknown";

export function trendFromReadings(values: number[]): Trend {
  if (values.length < 2) return "unknown";
  const recent = values.slice(0, 3);
  const older = values.slice(3, 6);
  if (older.length === 0) {
    const delta = recent[0]! - recent[recent.length - 1]!;
    if (delta >= 15) return "up";
    if (delta <= -15) return "down";
    return "stable";
  }
  const recentAvg = recent.reduce((a, b) => a + b, 0) / recent.length;
  const olderAvg = older.reduce((a, b) => a + b, 0) / older.length;
  const delta = recentAvg - olderAvg;
  if (delta >= 12) return "up";
  if (delta <= -12) return "down";
  return "stable";
}

export function trendLabel(trend: Trend): string {
  switch (trend) {
    case "up":
      return "ارتفاع";
    case "down":
      return "هبوط";
    case "stable":
      return "مستقر";
    default:
      return "غير متوفر";
  }
}

export function trendColor(trend: Trend): string {
  switch (trend) {
    case "up":
      return "var(--trend-up)";
    case "down":
      return "var(--trend-down)";
    case "stable":
      return "var(--trend-stable)";
    default:
      return "var(--trend-unknown)";
  }
}

export function glucoseStatus(
  value: number,
  low: number,
  high: number,
): "low" | "in" | "high" {
  if (value < low) return "low";
  if (value > high) return "high";
  return "in";
}
