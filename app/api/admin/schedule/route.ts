import { NextResponse } from "next/server";
import { assignSchedule, removeSchedule } from "@/lib/actions";
import { adminGuard } from "@/lib/guard";
import { back } from "@/lib/redirect";
import { isValidDate } from "@/lib/time";

export async function POST(req: Request) {
  const g = await adminGuard(req, "/dashboard");
  if (g instanceof NextResponse) return g;

  const form = await req.formData();
  const date = String(form.get("date") ?? "");
  const action = String(form.get("action") ?? "assign");
  const redirectTo = `/dashboard/schedules?tanggal=${encodeURIComponent(date)}`;

  if (!isValidDate(date)) return back(req, "/dashboard/schedules", "err", "Format tanggal tidak valid.");

  if (action === "delete") {
    removeSchedule(Number(form.get("id")));
    return back(req, redirectTo, "msg", "Jadwal dihapus.");
  }

  const res = assignSchedule(date, String(form.get("slot") ?? ""), Number(form.get("studio_id")), Number(form.get("host_id")));
  if (!res.ok) return back(req, redirectTo, "err", res.err);
  return back(req, redirectTo, "msg", "Jadwal disimpan.");
}
