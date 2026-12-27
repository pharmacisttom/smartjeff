import React from "react";
import EnterpriseModuleHeader from "@/components/enterprise/EnterpriseModuleHeader";
import EnterpriseModuleNav from "@/components/enterprise/EnterpriseModuleNav";
import { AlertTriangle } from "lucide-react";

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

export default async function PlatformDisasterRecoveryPage() {
  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <EnterpriseModuleHeader
        title="Disaster Recovery — Operator Runbook"
        subtitle="คู่มือปฏิบัติการสำหรับผู้ดูแล ยังไม่มีผลการซ้อมกู้คืนที่ระบบบันทึกและตรวจสอบได้"
        badge="DISASTER RECOVERY"
        breadcrumbs={[
          { label: "Admin", href: "/admin/dashboard" },
          { label: "Platform", href: "/admin/platform" },
          { label: "Disaster Recovery" },
        ]}
      />
      <EnterpriseModuleNav items={PLATFORM_NAV} />

      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-bold">ยังไม่มีหลักฐานการทดสอบกู้คืน (Restore Drill)</p>
            <p className="mt-1 text-xs leading-relaxed">
              ระบบนี้ไม่แสดงค่า RPO/RTO หรือสถานะ Failover แบบจำลอง ต้องบันทึกเวลาสำรอง ผลการตรวจ checksum เวลาที่ใช้กู้คืน
              และผู้ตรวจรับจากการซ้อมจริงในสภาพแวดล้อมแยกก่อนอ้างว่าพร้อมกู้คืน
            </p>
          </div>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-white">ขั้นตอนกู้คืนเบื้องต้น (Runbook)</h3>
        <ol className="list-decimal space-y-2 pl-5 text-xs leading-relaxed text-slate-300">
          <li>หยุดการรับคำขอที่เขียนข้อมูลและแจ้งผู้รับผิดชอบก่อนเริ่มกู้คืน</li>
          <li>ตรวจสอบไฟล์สำรองกับ manifest และ checksum และเตรียมคีย์ถอดรหัสจากพื้นที่จัดเก็บที่ปลอดภัย</li>
          <li>กู้คืนฐานข้อมูลลงฐานข้อมูลแยกชื่อที่ลงท้ายด้วย <code>_restore</code> หรือ <code>_drill</code> ก่อน</li>
          <li>กู้คืนไฟล์อัปโหลดลงโฟลเดอร์แยก ตรวจจำนวนไฟล์และเปิดทดสอบด้วยบัญชีทดสอบ</li>
          <li>ตรวจสอบ migration history, ตารางสำคัญ, trigger และ контрольยอดรวมโดยไม่เปิดเผยข้อมูลจริง</li>
          <li>บันทึกเวลาเริ่ม/สิ้นสุด ผู้ตรวจรับ และผลการทดสอบ จากนั้นจึงวางแผนสลับระบบจริง</li>
        </ol>
        <p className="text-xs text-slate-400">
          คำสั่งและตัวแปรที่ต้องใช้อยู่ในคู่มือ VPS และเอกสารฐานข้อมูลของโครงการ
        </p>
      </div>
    </div>
  );
}
