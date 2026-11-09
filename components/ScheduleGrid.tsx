"use client";

import { useRef, useState } from "react";
import { ConfirmButton, SubmitButton } from "./SubmitButton";

type Host = { id: number; name: string; initials: string; active: number };
type Cell = {
  studioId: number;
  studioName: string;
  slotStart: string;
  slotEnd: string;
  hostId?: number;
  hostName?: string;
  hostInitials?: string;
  hostActive?: number;
  scheduleId?: number;
};

export function ScheduleGrid({
  date,
  slots,
  studios,
  hosts,
  cells,
}: {
  date: string;
  slots: { start: string; end: string }[];
  studios: { id: number; name: string }[];
  hosts: Host[];
  cells: Cell[];
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState<{ studioId: number; slotStart: string; current?: number } | null>(null);
  const [hostId, setHostId] = useState("");

  const cellOf = (studioId: number, slotStart: string) =>
    cells.find((c) => c.studioId === studioId && c.slotStart === slotStart);

  function open(studioId: number, slotStart: string, current?: number) {
    setTarget({ studioId, slotStart, current });
    setHostId(current ? String(current) : "");
    dialogRef.current?.showModal();
  }

  const activeHosts = hosts.filter((h) => h.active === 1);
  const targetStudio = studios.find((s) => s.id === target?.studioId);

  return (
    <>
      <div className="matrix-scroll">
        <table className="matrix">
          <thead>
            <tr>
              <th scope="col" className="slot-col">Slot</th>
              {studios.map((s) => (
                <th key={s.id} scope="col">{s.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slots.map((slot) => (
              <tr key={slot.start}>
                <td className="slot-cell">
                  {slot.start}–{slot.end}
                </td>
                {studios.map((studio) => {
                  const c = cellOf(studio.id, slot.start);
                  const inactive = c?.hostActive === 0;
                  return (
                    <td key={studio.id}>
                      <div
                        className={`cell${c?.hostId ? " filled" : ""}${inactive ? " inactive-host" : ""}`}
                      >
                        {c?.hostId ? (
                          <>
                            <span className="cell-host">
                              <span className="avatar" style={{ width: 20, height: 20, fontSize: "0.6rem" }}>
                                {c.hostInitials}
                              </span>
                              {c.hostName}
                              {inactive ? <span className="badge badge-mute">nonaktif</span> : null}
                            </span>
                            <div className="cell-actions">
                              <button
                                type="button"
                                className="icon-btn"
                                onClick={() => open(studio.id, slot.start, c.hostId)}
                              >
                                Ganti
                              </button>
                              <form action="/api/admin/schedule" method="post">
                                <input type="hidden" name="action" value="delete" />
                                <input type="hidden" name="date" value={date} />
                                <input type="hidden" name="id" value={c.scheduleId} />
                                <ConfirmButton
                                  className="icon-btn"
                                  title="Hapus jadwal?"
                                  confirmLabel="Ya, hapus"
                                  message={`Jadwal ${c.hostName} di ${studio.name} slot ${slot.start} akan dihapus.`}
                                >
                                  Hapus
                                </ConfirmButton>
                              </form>
                            </div>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="cell-empty-btn"
                            onClick={() => open(studio.id, slot.start)}
                          >
                            + Pilih host
                          </button>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dialog ref={dialogRef} className="picker" aria-labelledby="picker-title">
        <form action="/api/admin/schedule" method="post">
          <div className="picker-head">
            <h2 id="picker-title">
              {target ? `${targetStudio?.name} · ${target.slotStart}` : "Pilih host"}
            </h2>
          </div>
          <div className="picker-body">
            <input type="hidden" name="date" value={date} />
            <input type="hidden" name="slot" value={target?.slotStart ?? ""} />
            <input type="hidden" name="studio_id" value={target?.studioId ?? ""} />
            <div className="field">
              <label htmlFor="host_id">Host aktif</label>
              <select
                id="host_id"
                name="host_id"
                required
                value={hostId}
                onChange={(e) => setHostId(e.target.value)}
              >
                <option value="" disabled>
                  Pilih host
                </option>
                {activeHosts.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
              <span className="field-hint">Host yang sudah terjadwal di jam yang sama akan ditolak.</span>
            </div>
          </div>
          <div className="picker-foot">
            <button type="button" className="btn btn-ghost" onClick={() => dialogRef.current?.close()}>
              Batal
            </button>
            <SubmitButton className="btn btn-primary" pendingLabel="Menyimpan…">
              Simpan jadwal
            </SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
