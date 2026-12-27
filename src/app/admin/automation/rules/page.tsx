import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function AutomationRulesPage() {
  return (
    <FeatureUnavailable
      title="กฎอัตโนมัติ (Business Rules Engine)"
      description="หน้าเดิมแสดงรายการกฎและสถานะเปิดใช้งานจากโค้ดคงที่ ยังไม่มีตารางกฎหรือตัวเรียกใช้ที่ยืนยันได้"
      detail="ห้ามใช้หน้านี้เป็นหลักฐานว่ากฎอนุมัติหรือคำนวณเงินเดือนถูกบังคับใช้แล้ว"
    />
  );
}
