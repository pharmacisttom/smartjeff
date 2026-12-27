import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function AdminExpensesPage() {
  return (
    <FeatureUnavailable
      title="อนุมัติค่าใช้จ่ายและการเดินทาง"
      description="ยังไม่มีโมเดล คำขอ และขั้นตอนอนุมัติที่บันทึกในฐานข้อมูล หน้าจอเดิมเป็นข้อมูลจำลองและไม่อนุญาตให้ใช้งานจริง"
      detail="ต้องสร้างแบบฟอร์มคำขอ หลักฐานค่าใช้จ่าย สายอนุมัติ และบันทึกตรวจสอบก่อนเปิดใช้งาน"
    />
  );
}
