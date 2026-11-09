import type { Metadata } from "next";
import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { redirect } from "next/navigation";
import { requireHost } from "@/lib/auth";
import { flash } from "@/lib/flash";
import { Shell } from "@/components/Shell";
import { Empty, FlashBox, Panel, StatusBadge, VerifyBadge } from "@/components/ui";
import { LiveTimer, StopForm } from "@/components/LiveTimer";
import { studios, openSessionOf, sessionsOfMonth, schedulesOnDate, sessionsOnDate } from "@/lib/queries";
import {
  SLOTS,
  addMonths,
  fmtDate,
  fmtDuration,
  fmtMonth,
  fmtNum,
  fmtRp,
  isSlotStartable,
  jakartaDate,
  jakartaMonth,
  jakartaTime,
  isValidMonth,
} from "@/lib/time";

export const metadata: Metadata = { title: "Sesi saya" };

export const dynamic = "force-dynamic";

export default async function HostPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireHost();
  const params = await searchParams;
  const f = flash(params);
  const today = jakartaDate();
  const month = isValidMonth(typeof params.bulan === "string" ? params.bulan : undefined)
    ? (params.bulan as string)
    : jakartaMonth();

  const open = openSessionOf(user.id);
  const studioList = studios();
  const history = sessionsOfMonth(user.id, month);
  const todaysSchedules = schedulesOnDate(today).filter((s) => s.user_id === user.id);
  const used = new Set(sessionsOnDate(today).map((s) => `${s.studio_id}:${s.slot_start}`));
  const studioName = (id: number) => studioList.find((s) => s.id === id)?.name ?? "—";

  return (
    <Shell
      user={user}
      title="Sesi saya"
      sub={`${fmtDate(today)} · ${user.name}`}
      actions={<Link className="btn btn-sm" href="/host/jadwal">Jadwal saya</Link>}
    >
      <FlashBox flash={f} />

      {open?.status === "berjalan" ? (
        <section className="live-card">
          <div className="live-card-main">
            <span className="badge badge-live">
              <span className="dot dot-pulse" aria-hidden="true" /> Sedang live
            </span>
            <h2 className="live-studio">{studioName(open.studio_id)}</h2>
            <p className="muted small">
              Slot {open.slot_start}–{open.slot_end} · mulai {jakartaTime(open.started_at)}
            </p>
            <div className="live-clock">
              <span id={`durasi-${open.id}`}>
                <LiveTimer startedAt={open.started_at} />
              </span>
            </div>
          </div>
          <div className="live-card-side">
            <StopForm sessionId={open.id} />
            <p className="muted small">Durasi dihitung dari waktu mulai aktual.</p>
          </div>
        </section>
      ) : null}

      {open?.status === "menunggu_hasil" ? (
        <Panel title="Isi hasil sesi">
          <div className="stack">
            <p className="muted small">
              {studioName(open.studio_id)} · slot {open.slot_start}–{open.slot_end} · live{" "}
              {jakartaTime(open.started_at)}–{jakartaTime(open.ended_at)} · durasi{" "}
              {fmtDuration((open.ended_at ?? 0) - open.started_at)}
            </p>
            <form action="/api/session/finish" method="post" className="stack">
              <input type="hidden" name="id" value={open.id} />
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="viewers">Total viewers</label>
                  <input id="viewers" name="viewers" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" required />
                </div>
                <div className="field">
                  <label htmlFor="gmv">Total GMV (Rp)</label>
                  <input id="gmv" name="gmv" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" required />
                </div>
                <div className="field">
                  <label htmlFor="commission">Estimasi komisi (Rp)</label>
                  <input id="commission" name="commission" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" required />
                </div>
                <div className="field">
                  <label htmlFor="closings">Total closing</label>
                  <input id="closings" name="closings" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" required />
                </div>
              </div>
              <div className="row">
                <SubmitButton className="btn btn-primary" pendingLabel="Memproses…">Simpan &amp; selesaikan sesi</SubmitButton>
                <span className="small muted">Sesi selesai setelah 4 angka tersimpan.</span>
              </div>
            </form>
          </div>
        </Panel>
      ) : null}

      {!open ? (
        <div className="split">
          <Panel title="Jadwal Anda hari ini">
            {todaysSchedules.length === 0 ? (
              <Empty>Belum ada jadwal untuk hari ini. Kamu tetap bisa memulai sesi manual.</Empty>
            ) : (
              <ul className="slot-list">
                {todaysSchedules.map((s) => {
                  const canStart = isSlotStartable(s.slot_start, today);
                  const passed = s.slot_end <= jakartaTime(Date.now());
                  return (
                    <li key={s.id}>
                      <div>
                        <strong>{s.studio}</strong>
                        <div className="small muted">
                          Slot {s.slot_start}–{s.slot_end}
                        </div>
                      </div>
                      {canStart ? (
                        <form action="/api/session/start" method="post">
                          <input type="hidden" name="studio" value={s.studio_id} />
                          <input type="hidden" name="slot" value={s.slot_start} />
                          <SubmitButton className="btn btn-sm btn-primary" pendingLabel="Memproses…">Mulai</SubmitButton>
                        </form>
                      ) : (
                        <span className="badge badge-mute">{passed ? "Lewat" : "Terjadwal"}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel title="Mulai sesi live manual">
            <form action="/api/session/start" method="post" className="stack">
              <div className="field">
                <label htmlFor="studio">Studio</label>
                <select id="studio" name="studio" required defaultValue="">
                  <option value="" disabled>
                    Pilih studio
                  </option>
                  {studioList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="slot">Slot</label>
                <select id="slot" name="slot" required defaultValue="">
                  <option value="" disabled>
                    Pilih slot
                  </option>
                  {SLOTS.map((slot) => {
                    const startable = isSlotStartable(slot.start, today);
                    return (
                      <option key={slot.start} value={slot.start} disabled={!startable}>
                        {slot.start}–{slot.end}
                        {startable ? "" : " · di luar waktu"}
                      </option>
                    );
                  })}
                </select>
                <span className="field-hint">
                  Slot terpakai ditolak server. Cek studio yang sudah dipakai di bawah.
                </span>
              </div>
              <SubmitButton className="btn btn-primary" pendingLabel="Memproses…">Mulai sesi</SubmitButton>
            </form>
            {used.size > 0 ? (
              <p className="small muted" style={{ marginTop: 12 }}>
                Terpakai hari ini:{" "}
                {[...used].map((k) => {
                  const i = k.indexOf(":");
                  return `${studioName(Number(k.slice(0, i)))} ${k.slice(i + 1)}`;
                }).join(" · ")}
              </p>
            ) : null}
          </Panel>
        </div>
      ) : null}

      <Panel
        title={`Riwayat sesi · ${fmtMonth(month)}`}
        tight
        actions={
          <div className="row">
            <Link className="btn btn-sm btn-ghost" href={`/host?bulan=${addMonths(month, -1)}`}>
              ‹ Sebelumnya
            </Link>
            <Link className="btn btn-sm btn-ghost" href={`/host?bulan=${addMonths(month, 1)}`}>
              Berikutnya ›
            </Link>
          </div>
        }
      >
        {history.length === 0 ? (
          <Empty>Belum ada sesi selesai bulan ini.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col">Tanggal</th>
                  <th scope="col">Studio</th>
                  <th scope="col">Slot</th>
                  <th scope="col">Live aktual</th>
                  <th scope="col">Durasi</th>
                  <th scope="col" className="num">Viewers</th>
                  <th scope="col" className="num">GMV</th>
                  <th scope="col" className="num">Komisi</th>
                  <th scope="col" className="num">Closing</th>
                  <th scope="col">Verifikasi</th>
                </tr>
              </thead>
              <tbody>
                {history.map((s) => (
                  <tr key={s.id}>
                    <td className="num">{fmtDate(s.date)}</td>
                    <td>{s.studio}</td>
                    <td className="num">{s.slot_start}</td>
                    <td className="num">
                      {jakartaTime(s.started_at)}–{jakartaTime(s.ended_at)}
                    </td>
                    <td className="num">{fmtDuration((s.ended_at ?? 0) - s.started_at)}</td>
                    <td className="num">{fmtNum(s.viewers)}</td>
                    <td className="num">{fmtRp(s.gmv)}</td>
                    <td className="num">{fmtRp(s.commission)}</td>
                    <td className="num">{fmtNum(s.closings)}</td>
                    <td>
                      <VerifyBadge verified={s.verified} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {open ? (
        <p className="small muted">
          Status sesi: <StatusBadge status={open.status} /> — selesaikan sesi ini sebelum memulai yang baru.
        </p>
      ) : null}
    </Shell>
  );
}
