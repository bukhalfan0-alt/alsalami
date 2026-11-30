import type { Lab, Meal, Reading } from "./types";
import { trendFromReadings, trendLabel } from "./types";

export function summarizeArabic(input: {
  patientName: string;
  readings: Reading[];
  meals: Meal[];
  labs: Lab[];
  question?: string;
}): string {
  const values = input.readings.map((r) => r.value_mgdl);
  const trend = trendFromReadings(values);
  const latest = values[0];
  const avg24 =
    values.length > 0
      ? Math.round(values.reduce((a, b) => a + b, 0) / values.length)
      : null;

  const lines: string[] = [];
  lines.push(`ملخص لـ ${input.patientName} (تحليل محلي — لا يغير الجرعات ولا يصف علاجاً):`);
  if (latest != null) {
    lines.push(`• آخر قراءة: ${latest} mg/dL — الاتجاه: ${trendLabel(trend)}.`);
  } else {
    lines.push("• لا توجد قراءات مسجّلة بعد.");
  }
  if (avg24 != null) {
    lines.push(`• متوسط القراءات المعروضة: ${avg24} mg/dL.`);
  }
  if (input.meals[0]) {
    const m = input.meals[0];
    lines.push(
      `• آخر وجبة: ${m.title}${m.carbs_g != null ? ` (~${m.carbs_g}غ كربوهيدرات)` : ""}.`,
    );
  }
  const hba = input.labs.filter((l) => l.test_name === "HbA1c");
  if (hba.length >= 2) {
    lines.push(`• HbA1c: من ${hba[1]!.value}% إلى ${hba[0]!.value}% (أحدث).`);
  } else if (hba[0]) {
    lines.push(`• HbA1c الأخير: ${hba[0].value}%.`);
  }

  const missing: string[] = [];
  if (values.length < 5) missing.push("المزيد من قراءات السكر");
  if (input.meals.length === 0) missing.push("تسجيل الوجبات");
  if (hba.length === 0) missing.push("نتيجة HbA1c");
  if (missing.length) {
    lines.push(`• معلومات ناقصة مفيدة للطبيب: ${missing.join("، ")}.`);
  }

  if (input.question?.trim()) {
    lines.push("");
    lines.push(`بخصوص سؤالك «${input.question.trim()}»:`);
    lines.push(
      "اعتمد على اتجاه القراءات والوجبات أعلاه مع طبيبك. هذا المساعد لا يقدّم وصفة طبية.",
    );
  }

  lines.push("");
  lines.push(
    "ملاحظة: استقرار الاتجاه لا يعني أن مستوى السكر طبيعي. لا تعتمد على هذا الملخص بدل تنبيهات الحساس.",
  );
  return lines.join("\n");
}
