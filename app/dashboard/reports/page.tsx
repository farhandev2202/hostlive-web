import type { Metadata } from "next";
import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { requireAdmin } from "@/lib/auth";
import { flash } from "@/lib/flash";
import { Shell } from "@/components/Shell";
import { FlashBox, Panel, Stat } from "@/components/ui";
import { perHostReport } from "@/lib/queries";
import { fmtMinutes, fmtMonth, fmtNum, fmtRp, isValidMonth, jakartaMonth } from "@/lib/time";

export const metadata: Metadata = { title: "Rekap bulanan" };

export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const f = flash(params);
  const raw = typeof params.bulan === "string" ? params.bulan : undefined;
  const month = raw && isValidMonth(raw) ? raw : jakartaMonth();

  const perHost = perHostReport(month);
  const totals = perHost.reduce(
    (acc, h) => ({
      sessions: acc.sessions + h.sessions,
      minutes: acc.minutes + h.minutes,
      viewers: acc.viewers + h.viewers,
      gmv: acc.gmv + h.gmv,
      commission: acc.commission + h.commission,
      closings: acc.closings + h.closings,
    }),
    { sessions: 0, minutes: 0, viewers: 0, gmv: 0, commission: 0, closings: 0 },
  );

  return (
    <Shell user={admin} title="Rekap bulanan" sub={`${fmtMonth(month)} · ${perHost.length} host`}>
      <FlashBox flash={f} />

      <Panel title="Periode">
        <form method="get" action="/dashboard/reports" className="filter-bar">
          <div className="field">
            <label htmlFor="bulan">Bulan</label>
            <input id="bulan" type="month" name="bulan" defaultValue={month} />
          </div>
          <SubmitButton className="btn btn-primary" pendingLabel="Memproses…">Tampilkan</SubmitButton>
          <Link className="btn" href={`/dashboard/reports.csv?bulan=${month}`} prefetch={false}>
            Unduh CSV
          </Link>
        </form>
      </Panel>

      <div className="grid-stats">
        <Stat label="Total sesi" value={fmtNum(totals.sessions)} />
        <Stat label="Total durasi live" value={fmtMinutes(totals.minutes)} />
        <Stat label="Total GMV" value={fmtRp(totals.gmv)} />
        <Stat label="Total komisi" value={fmtRp(totals.commission)} />
      </div>

      <Panel title="Per host" tight>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th scope="col">Host</th>
                <th scope="col" className="num">Sesi</th>
                <th scope="col" className="num">Durasi live</th>
                <th scope="col" className="num">Viewers</th>
                <th scope="col" className="num">GMV</th>
                <th scope="col" className="num">Estimasi komisi</th>
                <th scope="col" className="num">Closing</th>
              </tr>
            </thead>
            <tbody>
              {perHost.map((h) => (
                <tr key={h.id}>
                  <td>
                    <Link href={`/dashboard/hosts/${h.id}`}>{h.name}</Link>
                  </td>
                  <td className="num">{fmtNum(h.sessions)}</td>
                  <td className="num">{fmtMinutes(h.minutes)}</td>
                  <td className="num">{fmtNum(h.viewers)}</td>
                  <td className="num">{fmtRp(h.gmv)}</td>
                  <td className="num">{fmtRp(h.commission)}</td>
                  <td className="num">{fmtNum(h.closings)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="num">{fmtNum(totals.sessions)}</td>
                <td className="num">{fmtMinutes(totals.minutes)}</td>
                <td className="num">{fmtNum(totals.viewers)}</td>
                <td className="num">{fmtRp(totals.gmv)}</td>
                <td className="num">{fmtRp(totals.commission)}</td>
                <td className="num">{fmtNum(totals.closings)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>

      <p className="small muted">
        Rekap menghitung sesi berstatus selesai saja, termasuk yang belum diverifikasi. Urut dari GMV terbesar.
      </p>
    </Shell>
  );
}
