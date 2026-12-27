import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function OperationsPlanningPage() {
  return (
    <FeatureUnavailable
      title="วางแผนกำลังคนและจัดสรรอัตโนมัติ"
      description="หน้าเดิมใช้รายชื่อพนักงาน ไซต์ และพิกัดตัวอย่างในการคำนวณแผน จึงไม่สามารถใช้ตัดสินใจจัดกำลังคนจริงได้"
      detail="ต้องดึงไซต์ พนักงาน กะ และพิกัดจากฐานข้อมูลจริง พร้อมบันทึกแผนและผู้อนุมัติก่อนเปิดใช้งาน"
      backHref="/admin/attendance"
      backLabel="ไปหน้าอนุมัติเวลางาน"
    />
  );
}
