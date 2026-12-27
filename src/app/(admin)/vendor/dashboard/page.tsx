import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function VendorDashboardPage() {
  return (
    <FeatureUnavailable
      title="แดชบอร์ดผู้ให้บริการหลายองค์กร"
      description="หน้าเดิมแสดงผู้เช่าและรายได้จำลอง พร้อมปุ่มสวมสิทธิ์ที่ยังไม่ทำงาน ระบบจึงปิดหน้านี้"
      detail="ต้องมีข้อมูลผู้เช่าจากฐานข้อมูลจริงและกลไกสวมสิทธิ์ที่ตรวจสิทธิ์ บันทึกการตรวจสอบ และย้อนกลับได้ก่อนเปิดใช้งาน"
    />
  );
}
