import { sql } from "./db";

export type AlertSetting = {
  id: string;
  owner_id: string;
  patient_id: string;
  high_enabled: boolean;
  low_enabled: boolean;
  gap_enabled: boolean;
  high_mgdl: number;
  low_mgdl: number;
  gap_minutes: number;
};

export type AlertRow = {
  id: string;
  owner_id: string;
  patient_id: string;
  kind: string;
  title: string;
  body: string;
  severity: string;
  reading_value: number | null;
  acknowledged: boolean;
  created_at: string;
};

export async function ensureAlertSettings(
  ownerId: string,
  patientId: string,
  defaults?: { high?: number; low?: number },
): Promise<AlertSetting> {
  const existing = await sql<AlertSetting>(
    `select * from alert_settings where owner_id = $1 and patient_id = $2`,
    [ownerId, patientId],
  );
  if (existing[0]) return existing[0];
  const rows = await sql<AlertSetting>(
    `insert into alert_settings (owner_id, patient_id, high_mgdl, low_mgdl)
     values ($1, $2, $3, $4)
     returning *`,
    [ownerId, patientId, defaults?.high ?? 180, defaults?.low ?? 70],
  );
  return rows[0]!;
}

export async function evaluateAlertsForPatient(
  ownerId: string,
  patientId: string,
  patientName: string,
): Promise<AlertRow[]> {
  const settings = await ensureAlertSettings(ownerId, patientId);
  const readings = await sql<{ value_mgdl: number; recorded_at: string }>(
    `select value_mgdl, recorded_at from readings
     where owner_id = $1 and patient_id = $2
     order by recorded_at desc limit 5`,
    [ownerId, patientId],
  );
  const created: AlertRow[] = [];
  const latest = readings[0];

  const insert = async (
    kind: string,
    title: string,
    body: string,
    severity: string,
    reading_value: number | null,
  ) => {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const dup = await sql<{ id: string }>(
      `select id from alerts
       where owner_id = $1 and patient_id = $2 and kind = $3
         and created_at >= $4::timestamptz
       limit 1`,
      [ownerId, patientId, kind, since],
    );
    if (dup[0]) return;
    const rows = await sql<AlertRow>(
      `insert into alerts (owner_id, patient_id, kind, title, body, severity, reading_value)
       values ($1, $2, $3, $4, $5, $6, $7) returning *`,
      [ownerId, patientId, kind, title, body, severity, reading_value],
    );
    if (rows[0]) created.push(rows[0]);
  };

  if (latest) {
    if (settings.high_enabled && latest.value_mgdl >= settings.high_mgdl) {
      await insert(
        "high",
        `ارتفاع سكر — ${patientName}`,
        `القراءة ${latest.value_mgdl} mg/dL أعلى من حد التنبيه ${settings.high_mgdl}. لا يغني عن تنبيه الحساس.`,
        "high",
        latest.value_mgdl,
      );
    }
    if (settings.low_enabled && latest.value_mgdl <= settings.low_mgdl) {
      await insert(
        "low",
        `انخفاض سكر — ${patientName}`,
        `القراءة ${latest.value_mgdl} mg/dL أقل من حد التنبيه ${settings.low_mgdl}. لا يغني عن تنبيه الحساس.`,
        "low",
        latest.value_mgdl,
      );
    }
  }

  if (settings.gap_enabled) {
    const gapMs = settings.gap_minutes * 60 * 1000;
    const lastAt = latest ? new Date(latest.recorded_at).getTime() : 0;
    if (!latest || Date.now() - lastAt >= gapMs) {
      await insert(
        "gap",
        `انقطاع بيانات — ${patientName}`,
        latest
          ? `مرّ أكثر من ${settings.gap_minutes} دقيقة منذ آخر قراءة.`
          : "لا توجد قراءات مسجّلة بعد.",
        "warn",
        null,
      );
    }
  }

  return created;
}
