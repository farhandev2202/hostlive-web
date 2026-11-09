import type { Metadata } from "next";
import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { requireAdmin } from "@/lib/auth";
import { flash } from "@/lib/flash";
import { Shell } from "@/components/Shell";
import { FlashBox, Panel, Stat } from "@/components/ui";
import { ScheduleGrid } from "@/components/ScheduleGrid";
import { hosts, schedulesOnDate, studios } from "@/lib/queries";
import { SLOTS, addDays, fmtDate, isValidDate, jakartaDate } from "@/lib/time";

export const metadata: Metadata = { title: "Jadwal host" };

export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const f = flash(params);
  const raw = typeof params.tanggal === "string" ? params.tanggal : undefined;
  const date = isValidDate(raw) ? raw : jakartaDate();

  const studioList = studios();
  const rows = schedulesOnDate(date);
  const hostList = hosts();

  const filled = rows.length;
  const total = SLOTS.length * studioList.length;
  const assignedHosts = new Set(rows.map((r) => r.user_id)).size;
  const activeStudios = new Set(rows.map((r) => r.studio_id)).size;

  return (
    <Shell user={admin} title="Jadwal host" sub={`${fmtDate(date)} · ${rows.length} slot terisi`}>
      <FlashBox flash={f} />

      <div className="row">
        <Link className="btn btn-sm" href={`/dashboard/schedules?tanggal=${addDays(date, -1)}`}>
          ‹ Hari sebelumnya
        </Link>
        <form method="get" action="/dashboard/schedules" className="row">
          <input type="date" name="tanggal" defaultValue={date} aria-label="Tanggal jadwal" />
          <SubmitButton className="btn btn-sm" pendingLabel="Memproses…">Tampilkan</SubmitButton>
        </form>
        <Link className="btn btn-sm" href={`/dashboard/schedules?tanggal=${addDays(date, 1)}`}>
          Hari berikutnya ›
        </Link>
        <span className="spacer" />
        <Link className="btn btn-sm btn-ghost" href={`/dashboard/schedules?tanggal=${jakartaDate()}`}>
          Hari ini
        </Link>
      </div>

      <div className="grid-stats">
        <Stat label="Slot terjadwal" value={`${filled}/${total}`} />
        <Stat label="Host bertugas" value={assignedHosts} />
        <Stat label="Studio aktif" value={`${activeStudios}/${studioList.length}`} />
        <Stat label="Slot kosong" value={total - filled} />
      </div>

      <Panel title="Matriks slot × studio">
        <ScheduleGrid
          date={date}
          slots={SLOTS.map((s) => ({ start: s.start, end: s.end }))}
          studios={studioList}
          hosts={hostList.map((h) => ({ id: h.id, name: h.name, initials: h.initials, active: h.active }))}
          cells={rows.map((r) => ({
            studioId: r.studio_id,
            studioName: r.studio,
            slotStart: r.slot_start,
            slotEnd: r.slot_end,
            hostId: r.user_id,
            hostName: r.host,
            hostInitials: r.initials,
            hostActive: hostList.find((h) => h.id === r.user_id)?.active ?? 1,
            scheduleId: r.id,
          }))}
        />
      </Panel>

      <p className="small muted">
        Klik sel kosong untuk memilih host, atau Ganti/Hapus pada sel terisi. Host nonaktif tidak bisa dipilih.
      </p>
    </Shell>
  );
}
