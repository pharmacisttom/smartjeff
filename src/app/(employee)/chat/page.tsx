import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function EmployeeChatPage() {
  return (
    <FeatureUnavailable
      title="ผู้ช่วย AI ฝ่ายบุคคล"
      description="ผู้ช่วยในหน้าเดิมตอบตามคำสำคัญและไม่บันทึกบทสนทนา ระบบจึงยังไม่เปิดให้ใช้งานจริง"
      detail="กรุณาติดต่อฝ่ายบุคคลผ่านช่องทางที่องค์กรกำหนดสำหรับคำถามเรื่องเงินเดือน การลา และสิทธิประโยชน์"
      backHref="/check-in"
      backLabel="กลับหน้าลงเวลา"
    />
  );
}
