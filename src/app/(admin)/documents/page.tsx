import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function DocumentsPage() {
  return (
    <FeatureUnavailable
      title="เอกสารและวันหมดอายุ"
      description="ยังไม่มีระบบจัดเก็บเอกสารและการแจ้งเตือนวันหมดอายุที่บันทึกในฐานข้อมูล หน้าเดิมแสดงรายการและสถานะจำลอง"
      detail="ต้องมีที่จัดเก็บเอกสารส่วนตัว สิทธิ์การเข้าถึง และการคำนวณสถานะจากวันที่จริงก่อนเปิดใช้งาน"
    />
  );
}
