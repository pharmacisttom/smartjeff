import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function OperationsMapPage() {
  return (
    <FeatureUnavailable
      title="แผนที่ติดตามพนักงานแบบเรียลไทม์"
      description="หน้าเดิมเป็นแผนที่สาธิตที่ใช้ตำแหน่งตัวอย่าง ไม่ได้เชื่อมกับพิกัดลงเวลาจริงและยังไม่มีการควบคุมสิทธิ์ระดับข้อมูล"
      detail="ระบบมีหน้าศูนย์บัญชาการที่ใช้ข้อมูลลงเวลาจริงแล้วสำหรับผู้มีสิทธิ์ dashboard.read"
      backHref="/admin/attendance"
      backLabel="ไปหน้าอนุมัติเวลางาน"
    />
  );
}
