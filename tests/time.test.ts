import { test } from "node:test";
import assert from "node:assert/strict";

process.env.HOSTLIVE_DB = ":memory:";

const {
  SLOTS,
  getSlot,
  isSlotStartable,
  jakartaDate,
  jakartaMonth,
  jakartaMinutes,
  jakartaTime,
  isValidDate,
  isValidMonth,
  monthRange,
  addDays,
  addMonths,
  isHanging,
  HANGING_RUNNING_MS,
  HANGING_WAITING_MS,
} = await import("../lib/time.ts");

test("24 slot satu jam mulai 00:00", () => {
  assert.equal(SLOTS.length, 24);
  assert.equal(SLOTS[0].start, "00:00");
  assert.equal(SLOTS[0].end, "01:00");
  assert.equal(SLOTS[23].start, "23:00");
  assert.equal(SLOTS[23].end, "24:00");
  assert.equal(getSlot("08:00")?.startMin, 480);
  assert.equal(getSlot("00:00")?.startMin, 0);
  assert.equal(getSlot("24:00"), undefined);
});

test("Jakarta UTC+7 dan tanggal ikut bergeser lewat tengah malam", () => {
  // 2026-03-10T18:30:00Z = 2026-03-11 01:30 WIB
  const d = new Date("2026-03-10T18:30:00Z");
  assert.equal(jakartaDate(d), "2026-03-11");
  assert.equal(jakartaMonth(d), "2026-03");
  assert.equal(jakartaMinutes(d), 90);
  assert.equal(jakartaTime(d.getTime()), "01:30");
});

test("isSlotStartable: mulai 10 menit sebelum slot sampai akhir slot", () => {
  const at = (hhmm: string) => new Date(`2026-05-01T${hhmm}:00+07:00`);
  const date = "2026-05-01";
  assert.equal(isSlotStartable("10:00", date, at("09:49")), false);
  assert.equal(isSlotStartable("10:00", date, at("09:50")), true);
  assert.equal(isSlotStartable("10:00", date, at("10:59")), true);
  assert.equal(isSlotStartable("10:00", date, at("11:00")), false);
  assert.equal(isSlotStartable("10:00", "2026-05-02", at("10:00")), false);
});

test("rentang bulan dan aritmetika tanggal", () => {
  assert.deepEqual(monthRange("2026-02"), ["2026-02-01", "2026-02-28"]);
  assert.deepEqual(monthRange("2024-02"), ["2024-02-01", "2024-02-29"]);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addMonths("2026-01", -1), "2025-12");
  assert.equal(addMonths("2026-12", 1), "2027-01");
});

test("validasi format tanggal dan bulan", () => {
  assert.equal(isValidDate("2026-02-29"), false);
  assert.equal(isValidDate("2024-02-29"), true);
  assert.equal(isValidDate("2026-2-1"), false);
  assert.equal(isValidMonth("2026-13"), false);
  assert.equal(isValidMonth("2026-12"), true);
});

test("deteksi sesi menggantung", () => {
  const now = 10_000_000_000;
  const run = (elapsed: number) =>
    isHanging({ status: "berjalan", started_at: now - elapsed, ended_at: null }, now);
  assert.equal(run(HANGING_RUNNING_MS - 1), false);
  assert.equal(run(HANGING_RUNNING_MS + 1), true);

  const wait = (elapsed: number) =>
    isHanging({ status: "menunggu_hasil", started_at: now - 5_400_000, ended_at: now - elapsed }, now);
  assert.equal(wait(HANGING_WAITING_MS - 1), false);
  assert.equal(wait(HANGING_WAITING_MS + 1), true);
  assert.equal(isHanging({ status: "selesai", started_at: 0, ended_at: 1 }, now), false);
});
