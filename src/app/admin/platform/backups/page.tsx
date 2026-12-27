import React from "react";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import EnterpriseModuleHeader from "@/components/enterprise/EnterpriseModuleHeader";
import EnterpriseModuleNav from "@/components/enterprise/EnterpriseModuleNav";
import { AlertTriangle, CheckCircle2, Clock, Database, HardDrive, ShieldCheck } from "lucide-react";
import { parseBackupManifest, type BackupManifest } from "@/lib/backup/manifest";

export const dynamic = "force-dynamic";

const PLATFORM_NAV = [
  { label: "ภาพรวมระบบ", href: "/admin/platform" },
  { label: "สุขภาพระบบ (Health)", href: "/admin/platform/health" },
  { label: "สำรองข้อมูล (Backups)", href: "/admin/platform/backups" },
  { label: "Background Workers", href: "/admin/platform/workers" },
  { label: "คิวงาน (Queues)", href: "/admin/platform/queues" },
  { label: "เหตุขัดข้อง (Incidents)", href: "/admin/platform/incidents" },
  { label: "กู้คืนระบบ (DR)", href: "/admin/platform/disaster-recovery" },
];

type BackupView = {
  manifests: BackupManifest[];
  state: "unconfigured" | "unavailable" | "ready";
};

async function loadBackups(): Promise<BackupView> {
  const directory = process.env.BACKUP_STATUS_DIR;
  if (!directory) return { manifests: [], state: "unconfigured" };

  try {
    const names = (await readdir(directory))
      .filter((name) => name.endsWith(".manifest.json"))
      .sort()
      .reverse()
      .slice(0, 20);
    const manifests: BackupManifest[] = [];
    for (const name of names) {
      const raw = await readFile(path.join(directory, name), "utf8");
      const parsed = parseBackupManifest(raw);
      if (parsed) manifests.push(parsed);
    }
    manifests.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return { manifests, state: "ready" };
  } catch {
    return { manifests: [], state: "unavailable" };
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default async function PlatformBackupsPage() {
  const { manifests, state } = await loadBackups();
  const latest = manifests[0];
  const latestDatabase = latest?.files.find((file) => file.kind === "database");
  const encryptionLabel = latest
    ? latest.encryption === "gpg"
      ? "GPG"
      : latest.encryption === "openssl"
        ? "OpenSSL AES-256-CBC"
        : "ไม่ได้เข้ารหัส"
    : "—";

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <EnterpriseModuleHeader
        title="Backup Evidence & Archive Status"
        subtitle="แสดงเฉพาะไฟล์ manifest ที่สคริปต์สำรองข้อมูลเขียนไว้จริง ไม่มีสถานะหรือประวัติจำลอง"
        badge="BACKUPS & STORAGE"
        breadcrumbs={[
          { label: "Admin", href: "/admin/dashboard" },
          { label: "Platform", href: "/admin/platform" },
          { label: "Backups" },
        ]}
      />
      <EnterpriseModuleNav items={PLATFORM_NAV} />

      {state === "unconfigured" && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold">ยังไม่ได้เชื่อมต่อบันทึกการสำรองข้อมูล</p>
              <p className="mt-1 text-xs leading-relaxed">
                ตั้งค่า <code className="rounded bg-black/10 px-1">BACKUP_STATUS_DIR</code>{" "}
                ให้ชี้ไปยังโฟลเดอร์ที่สคริปต์สำรองข้อมูลเขียน manifest ระบบจะแสดงหลักฐานจริงจากโฟลเดอร์นั้นเท่านั้น
                การสำรองข้อมูลยังไม่ถือว่ายืนยันแล้วจนกว่าจะมีการซ้อมกู้คืน
              </p>
            </div>
          </div>
        </div>
      )}
      {state === "unavailable" && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-5 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100">
          อ่านโฟลเดอร์บันทึกการสำรองข้อมูลไม่ได้ กรุณาตรวจสอบสิทธิ์ของ process แอปและค่า BACKUP_STATUS_DIR
        </div>
      )}
      {state === "ready" && manifests.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          ยังไม่พบไฟล์ manifest ที่ถูกต้องในโฟลเดอร์ที่ตั้งค่าไว้
        </div>
      )}

      {latest && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase">Latest Manifest</span>
                <Clock className="w-4 h-4 text-blue-400" />
              </div>
              <p className="text-lg font-bold text-white mt-1">{latest.id}</p>
              <p className="text-xs text-slate-400 mt-1">
                {new Date(latest.createdAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}
              </p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase">Database</span>
                <Database className="w-4 h-4 text-purple-400" />
              </div>
              <p className="text-lg font-bold text-purple-300 mt-1">{latest.database}</p>
              <p className="text-xs text-slate-400 mt-1">
                {latestDatabase ? formatBytes(latestDatabase.bytes) : "—"}
              </p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase">Encryption</span>
                <ShieldCheck className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-lg font-bold text-amber-300 mt-1">{encryptionLabel}</p>
              <p className="text-xs text-slate-400 mt-1">
                {latest.encryption === "none" ? "ไม่ควรใช้กับข้อมูลจริง" : "เข้ารหัสไฟล์ในชุดสำรอง"}
              </p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase">Uploaded Files</span>
                <HardDrive className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-lg font-bold text-emerald-300 mt-1">
                {latest.includesUploads ? "รวมในชุดสำรอง" : "ไม่ได้รวม"}
              </p>
              <p className="text-xs text-slate-400 mt-1">ยังไม่มีบันทึกผลการซ้อมกู้คืนในระบบ</p>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-white">ไฟล์สำรองล่าสุดจาก manifest</h3>
              <p className="text-xs text-slate-400">
                Checksum ด้านล่างคือค่าที่สคริปต์บันทึกตอนสร้างไฟล์ ควรตรวจซ้ำและซ้อมกู้คืนตามคู่มือก่อนถือว่าผ่าน
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-800/60 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-medium">ประเภท</th>
                    <th className="py-3 px-4 font-medium">ไฟล์</th>
                    <th className="py-3 px-4 font-medium">ขนาด</th>
                    <th className="py-3 px-4 font-medium">SHA-256</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {latest.files.map((file) => (
                    <tr key={`${file.kind}-${file.file}`}>
                      <td className="py-3 px-4 font-medium text-white">
                        {file.kind === "database" ? "ฐานข้อมูล" : "ไฟล์อัปโหลด"}
                      </td>
                      <td className="py-3 px-4 font-mono">{file.file}</td>
                      <td className="py-3 px-4 font-mono">{formatBytes(file.bytes)}</td>
                      <td className="py-3 px-4 font-mono break-all">{file.sha256}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {manifests.length > 1 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-3">
              <h3 className="text-base font-semibold text-white">ประวัติ manifest ล่าสุด ({manifests.length})</h3>
              <div className="divide-y divide-slate-800 text-xs">
                {manifests.map((manifest) => (
                  <div key={manifest.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="font-mono text-blue-300">{manifest.id}</span>
                    <span className="text-slate-400">
                      {new Date(manifest.createdAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" /> manifest อ่านได้
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
