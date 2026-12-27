"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Calendar, CheckCircle2, Clock, MapPin, RefreshCw, XCircle } from "lucide-react";
import { showConfirm, showError, showSuccess, showWarning } from "@/lib/swal";

type AttendanceRow = {
  id: string;
  type: string;
  timestamp: string;
  lat: number;
  lng: number;
  distance: number;
  isWithinGeofence: boolean;
  isApproved: boolean;
  approvalStatus: string;
  note?: string | null;
  employee: {
    code: string;
    prefix?: string | null;
    firstName: string;
    lastName: string;
    position: string;
    site?: { code: string; name: string } | null;
  };
};

function todayInBangkok(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export default function AdminAttendancePage() {
  const [date, setDate] = useState(todayInBangkok);
  const [status, setStatus] = useState("all");
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [workingId, setWorkingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams();
      if (date) query.set("date", date);
      if (status !== "all") query.set("status", status);
      const response = await fetch(`/api/admin/attendance?${query.toString()}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "ATTENDANCE_QUERY_FAILED");
      }
      setRows(Array.isArray(payload.attendances) ? payload.attendances : []);
    } catch (caught) {
      setRows([]);
      setError(caught instanceof Error ? caught.message : "โหลดข้อมูลไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [date, status]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(
    () => ({
      total: rows.length,
      pending: rows.filter((row) => row.approvalStatus === "PENDING").length,
      approved: rows.filter((row) => row.approvalStatus === "APPROVED").length,
      outside: rows.filter((row) => !row.isWithinGeofence).length,
    }),
    [rows]
  );

  const updateOne = async (id: string, action: "APPROVE" | "REJECT") => {
    if (action === "REJECT") {
      const confirmed = await showConfirm(
        "ยืนยันการปฏิเสธ",
        "คุณต้องการปฏิเสธรายการลงเวลานี้ใช่หรือไม่?",
        "ปฏิเสธ",
        "ยกเลิก"
      );
      if (!confirmed) return;
    }
    setWorkingId(id);
    try {
      const response = await fetch("/api/admin/attendance", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [id], action }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ATTENDANCE_UPDATE_FAILED");
      if (action === "APPROVE") showSuccess("อนุมัติแล้ว", "บันทึกสถานะลงในฐานข้อมูลเรียบร้อย");
      else showWarning("ปฏิเสธแล้ว", "บันทึกสถานะลงในฐานข้อมูลเรียบร้อย");
      await load();
    } catch (caught) {
      showError("บันทึกไม่สำเร็จ", caught instanceof Error ? caught.message : "ไม่สามารถบันทึกได้");
    } finally {
      setWorkingId(null);
    }
  };

  const approveAllPending = async () => {
    const ids = rows.filter((row) => row.approvalStatus === "PENDING").map((row) => row.id);
    if (ids.length === 0) return;
    const confirmed = await showConfirm(
      "อนุมัติรายการที่รอทั้งหมด",
      `ยืนยันอนุมัติ ${ids.length} รายการในวันที่เลือก?`,
      "อนุมัติทั้งหมด",
      "ยกเลิก"
    );
    if (!confirmed) return;
    setWorkingId("bulk");
    try {
      const response = await fetch("/api/admin/attendance", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, action: "APPROVE" }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "ATTENDANCE_UPDATE_FAILED");
      showSuccess("อนุมัติแล้ว", `อัปเดต ${ids.length} รายการในฐานข้อมูลเรียบร้อย`);
      await load();
    } catch (caught) {
      showError("บันทึกไม่สำเร็จ", caught instanceof Error ? caught.message : "ไม่สามารถบันทึกได้");
    } finally {
      setWorkingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-20 font-sans">
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-800 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 text-white shadow-xl md:flex-row md:items-center md:justify-between">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-indigo-400">
            Attendance Review
          </span>
          <h1 className="mt-1 text-2xl font-black tracking-tight">ตรวจสอบและอนุมัติเวลาปฏิบัติงาน</h1>
          <p className="mt-1 text-xs text-slate-300">
            ข้อมูลทั้งหมดอ่านและบันทึกจากฐานข้อมูลจริง ไม่มีรายการตัวอย่างในหน้านี้
          </p>
        </div>
        <button
          onClick={approveAllPending}
          disabled={counts.pending === 0 || workingId !== null}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" />
          อนุมัติที่รอทั้งหมด ({counts.pending})
        </button>
      </div>

      <div className="grid gap-3 rounded-3xl border border-surface-border bg-surface-card p-4 shadow-sm md:grid-cols-[1fr_1fr_auto]">
        <label className="space-y-1 text-xs font-bold text-content-secondary">
          <span className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" /> วันที่ (เวลาไทย)
          </span>
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="w-full rounded-xl border border-surface-border bg-surface-bg px-3 py-2 text-sm text-content-primary"
          />
        </label>
        <label className="space-y-1 text-xs font-bold text-content-secondary">
          <span>สถานะ</span>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="w-full rounded-xl border border-surface-border bg-surface-bg px-3 py-2 text-sm text-content-primary"
          >
            <option value="all">ทั้งหมด</option>
            <option value="pending">รออนุมัติ</option>
            <option value="approved">อนุมัติแล้ว</option>
          </select>
        </label>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 self-end rounded-xl border border-surface-border bg-surface-subtle px-4 py-2.5 text-xs font-bold text-content-primary disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> โหลดใหม่
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["รายการทั้งหมด", counts.total, "text-content-primary"],
          ["รออนุมัติ", counts.pending, "text-amber-600"],
          ["อนุมัติแล้ว", counts.approved, "text-emerald-600"],
          ["นอกรัศมี Geofence", counts.outside, "text-rose-600"],
        ].map(([label, value, color]) => (
          <div key={String(label)} className="rounded-2xl border border-surface-border bg-surface-card p-4">
            <p className="text-xs font-bold text-content-muted">{label}</p>
            <p className={`mt-1 text-2xl font-black ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm font-semibold text-rose-700">
          {error === "Forbidden"
            ? "บัญชีนี้ไม่มีสิทธิ์จัดการเวลางาน (ต้องเป็น ADMIN, SUPERADMIN, HR หรือ OPERATIONS)"
            : "โหลดข้อมูลเวลางานไม่สำเร็จ กรุณาลองใหม่"}
        </div>
      )}

      <div className="overflow-hidden rounded-3xl border border-surface-border bg-surface-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-subtle text-content-muted">
              <tr>
                <th className="px-4 py-3 font-bold">พนักงาน</th>
                <th className="px-4 py-3 font-bold">ไซต์งาน</th>
                <th className="px-4 py-3 font-bold">ประเภท</th>
                <th className="px-4 py-3 font-bold">เวลา (ไทย)</th>
                <th className="px-4 py-3 font-bold">ระยะห่าง</th>
                <th className="px-4 py-3 font-bold">Geofence</th>
                <th className="px-4 py-3 font-bold">สถานะ</th>
                <th className="px-4 py-3 text-right font-bold">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border text-content-secondary">
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-surface-subtle/60">
                  <td className="px-4 py-3">
                    <p className="font-bold text-content-primary">
                      {row.employee.prefix || ""} {row.employee.firstName} {row.employee.lastName}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-content-muted">
                      {row.employee.code} · {row.employee.position}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {row.employee.site ? `${row.employee.site.code} — ${row.employee.site.name}` : "—"}
                  </td>
                  <td className="px-4 py-3 font-semibold">{row.type}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {formatTime(row.timestamp)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {Math.round(row.distance)} ม.
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={row.isWithinGeofence ? "text-emerald-600" : "text-rose-600"}>
                      {row.isWithinGeofence ? "ในพื้นที่" : "นอกพื้นที่"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-1 text-[11px] font-bold ${
                        row.approvalStatus === "APPROVED"
                          ? "bg-emerald-500/10 text-emerald-600"
                          : row.approvalStatus === "REJECTED"
                            ? "bg-rose-500/10 text-rose-600"
                            : "bg-amber-500/10 text-amber-600"
                      }`}
                    >
                      {row.approvalStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.approvalStatus === "PENDING" ? (
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => updateOne(row.id, "APPROVE")}
                          disabled={workingId !== null}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-bold text-white disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> อนุมัติ
                        </button>
                        <button
                          onClick={() => updateOne(row.id, "REJECT")}
                          disabled={workingId !== null}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 font-bold text-white disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" /> ปฏิเสธ
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-content-muted">บันทึกแล้ว</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && !error && rows.length === 0 && (
          <div className="p-8 text-center text-sm text-content-muted">ไม่พบรายการลงเวลาในเงื่อนไขที่เลือก</div>
        )}
        {loading && <div className="p-8 text-center text-sm text-content-muted">กำลังโหลดข้อมูล...</div>}
      </div>
    </div>
  );
}
