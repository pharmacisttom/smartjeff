import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function SupportPage() {
  return (
    <FeatureUnavailable
      title="ระบบตั๋วสนับสนุน"
      description="ยังไม่มีฐานข้อมูลตั๋ว การตอบกลับ และ SLA จริง ระบบจึงไม่แสดงรายการหรือแจ้งว่าส่งคำตอบสำเร็จ"
      detail="ระหว่างนี้ให้ติดต่อผู้ดูแลระบบผ่านช่องทางที่องค์กรกำหนด"
    />
  );
}
