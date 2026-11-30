import { seedLock, sql } from "./db";

export async function ensureSeed(ownerId: string): Promise<void> {
  await seedLock(ownerId, async () => {
    const existing = await sql<{ count: string }>(
      "select count(*)::text as count from patients where owner_id = $1",
      [ownerId],
    );
    if (Number(existing[0]?.count ?? 0) > 0) return;

    const patients = await sql<{ id: string }>(
      `insert into patients (owner_id, name, birth_year, relation, mode, avatar, target_low, target_high)
       values
         ($1, 'سيف', 2018, 'ابن', 'kids', 'falcon', 70, 180),
         ($1, 'مريم', 1990, 'أم', 'adult', 'adult', 70, 160)
       returning id`,
      [ownerId],
    );

    const seif = patients[0]!.id;
    const maryam = patients[1]!.id;
    const now = Date.now();

    const seifReadings = [206, 198, 185, 172, 160, 145, 138, 152, 168, 175];
    for (let i = 0; i < seifReadings.length; i++) {
      const at = new Date(now - i * 90 * 60 * 1000).toISOString();
      await sql(
        `insert into readings (owner_id, patient_id, value_mgdl, source, note, recorded_at)
         values ($1, $2, $3, 'manual', $4, $5)`,
        [
          ownerId,
          seif,
          seifReadings[i],
          i === 0 ? "قراءة توضيحية" : null,
          at,
        ],
      );
    }

    const maryamReadings = [112, 118, 105, 98, 121, 130, 115];
    for (let i = 0; i < maryamReadings.length; i++) {
      const at = new Date(now - i * 120 * 60 * 1000).toISOString();
      await sql(
        `insert into readings (owner_id, patient_id, value_mgdl, source, recorded_at)
         values ($1, $2, $3, 'manual', $4)`,
        [ownerId, maryam, maryamReadings[i], at],
      );
    }

    await sql(
      `insert into meals (owner_id, patient_id, title, carbs_g, calories, note, recorded_at)
       values
         ($1, $2, 'فطور إماراتي — خبز وجبن', 42, 380, 'بيانات غذائية مدخلة', $3),
         ($1, $2, 'وجبة خفيفة — تفاح', 18, 95, null, $4)`,
      [
        ownerId,
        seif,
        new Date(now - 3 * 60 * 60 * 1000).toISOString(),
        new Date(now - 60 * 60 * 1000).toISOString(),
      ],
    );

    await sql(
      `insert into activities (owner_id, patient_id, kind, value, unit, note, recorded_at)
       values
         ($1, $2, 'insulin_rapid', 4, 'وحدة', 'أنسولين سريع', $3),
         ($1, $2, 'insulin_long', 8, 'وحدة', 'أنسولين طويل', $4),
         ($1, $2, 'water', 1.2, 'لتر', null, $5),
         ($1, $2, 'ketone', 0.2, 'mmol/L', null, $6)`,
      [
        ownerId,
        seif,
        new Date(now - 2.5 * 60 * 60 * 1000).toISOString(),
        new Date(now - 10 * 60 * 60 * 1000).toISOString(),
        new Date(now - 30 * 60 * 1000).toISOString(),
        new Date(now - 5 * 60 * 60 * 1000).toISOString(),
      ],
    );

    await sql(
      `insert into labs (owner_id, patient_id, test_name, value, unit, recorded_at)
       values
         ($1, $2, 'HbA1c', '7.1', '%', $3),
         ($1, $2, 'HbA1c', '9.2', '%', $4),
         ($1, $2, 'C-Peptide', '0.7', 'ng/mL', $3),
         ($1, $2, 'C-Peptide', '0.5', 'ng/mL', $4),
         ($1, $2, 'GAD65 / IA-2 / ZnT8', 'قيد الانتظار', null, $3)`,
      [
        ownerId,
        seif,
        new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString(),
        new Date(now - 120 * 24 * 60 * 60 * 1000).toISOString(),
      ],
    );
  });
}
