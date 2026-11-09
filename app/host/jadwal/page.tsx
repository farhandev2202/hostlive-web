import type { Metadata } from "next";
import { requireHost } from "@/lib/auth";
import { flash } from "@/lib/flash";
import { Shell } from "@/components/Shell";
import { Empty, FlashBox, Panel, Stat } from "@/components/ui";
import { openSessionOf, schedulesOfHost } from "@/lib/queries";
import {
  addMonths,
  fmtDate,
  fmtMonth,
  isSlotStartable,
  jakartaDate,
  jakartaMonth,
  isValidMonth,
  monthRange,
} from "@/lib/time";

export const metadata: Metadata = { title: "Jadwal saya" };

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  live: "Sedang live",
  ready: "Siap dimulai",
  scheduled: "Terjadwal",
  past: "Lewat",
};

function statusOf(date: string, slotStart: string, open: boolean, today: string): string {
  if (open) return "live";
  if (date === today) return isSlotStartable(slotStart, date) ? "ready" : "past";
  return date > today ? "scheduled" : "past";
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireHost();
  const params = await searchParams;
  const f = flash(params);
  const today = jakartaDate();
  const mode = params.tampilan === "bulan" ? "bulan" : "mendatang";
  const month = isValidMonth(typeof params.bulan === "string" ? params.bulan : undefined)
    ? (params.bulan as string)
    : jakartaMonth();

  const open = openSessionOf(user.id);
  const [from, to] = monthRange(month);
  const rows =
    mode === "bulan"
      ? schedulesOfHost(user.id, from, to)
      : schedulesOfHost(user.id, today);

  const monthRows = schedulesOfHost(user.id, from, to);
  const todayCount = monthRows.filter((r) => r.date === today).length;
  const upcoming = schedulesOfHost(user.id, today).length;

  return (
    <Shell user={user} title="Jadwal saya" sub={user.name}>
      <FlashBox flash={f} />

      <div className="grid-stats">
        <Stat label="Jadwal hari ini" value={todayCount} />
        <Stat label="Jadwal bulan ini" value={monthRows.length} note={fmtMonth(month)} />
        <Stat label="Total mendatang" value={upcoming} note="Dari hari ini" />
        <Stat
          label="Status"
          value={open ? <span className="badge badge-live">Sedang live</span> : "Siap"}
          note={open ? "Selesaikan sesi dulu" : "Bisa mulai saat jendela tiba"}
        />
      </div>

      <Panel
        title={mode === "bulan" ? `Jadwal ${fmtMonth(month)}` : "Jadwal mendatang"}
        tight
        actions={
          <div className="row">
            <a className="btn btn-sm btn-ghost" href="/host/jadwal">
              Mendatang
            </a>
            <a className="btn btn-sm btn-ghost" href={`/host/jadwal?tampilan=bulan&bulan=${addMonths(month, -1)}`}>
              ‹ {fmtMonth(addMonths(month, -1))}
            </a>
            <a className="btn btn-sm btn-ghost" href={`/host/jadwal?tampilan=bulan&bulan=${addMonths(month, 1)}`}>
              {fmtMonth(addMonths(month, 1))} ›
            </a>
          </div>
        }
      >
        {rows.length === 0 ? (
          <Empty>Belum ada jadwal dari admin untuk periode ini.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col">Tanggal</th>
                  <th scope="col">Studio</th>
                  <th scope="col">Slot</th>
                  <th scope="col">Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = statusOf(r.date, r.slot_start, !!open, today);
                  const canStart = st === "ready" && !open;
                  return (
                    <tr key={r.id}>
                      <td className="num">{fmtDate(r.date)}</td>
                      <td>{r.studio}</td>
                      <td className="num">
                        {r.slot_start}–{r.slot_end}
                      </td>
                      <td>
                        <span
                          className={
                            st === "live"
                              ? "badge badge-live"
                              : st === "ready"
                                ? "badge badge-done"
                                : st === "scheduled"
                                  ? "badge badge-mute"
                                  : "badge badge-wait"
                          }
                        >
                          {LABEL[st]}
                        </span>
                      </td>
                      <td>
                        {canStart ? (
                          <form action="/api/session/start" method="post">
                            <input type="hidden" name="studio" value={r.studio_id} />
                            <input type="hidden" name="slot" value={r.slot_start} />
                            <button className="btn btn-sm btn-primary" type="submit">
                              Mulai live
                            </button>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </Shell>
  );
}
