import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function AIPoliciesPage() {
  return (
    <FeatureUnavailable
      title="นโยบายความปลอดภัย AI"
      description="หน้าเดิมแสดงสถานะ ENFORCED และเปอร์เซ็นต์การปฏิบัติตามจากรายการคงที่ ยังไม่มีระบบ AI หรือการบังคับใช้นโยบายจริงในผลิตภัณฑ์"
      detail="นโยบายจะเปิดเผยได้เมื่อมีบันทึกเวอร์ชัน ผู้อนุมัติ และผลทดสอบการบังคับใช้จากระบบจริง"
    />
  );
}
