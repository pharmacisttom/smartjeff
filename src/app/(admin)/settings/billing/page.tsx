import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function BillingSettingsPage() {
  return (
    <FeatureUnavailable
      title="การเรียกเก็บเงินและแพ็กเกจ"
      description="ระบบใบแจ้งหนี้ การตัดเงินผ่านบัตร และการดาวน์โหลดใบกำกับภาษียังไม่ได้เชื่อมต่อผู้ให้บริการจริง จึงปิดหน้านี้เพื่อไม่ให้แสดงรายการหรือสถานะชำระเงินจำลอง"
      detail="ก่อนเปิดใช้งานจริงต้องมี API ฝั่งเซิร์ฟเวอร์ที่ตรวจสิทธิ์ บันทึกใบแจ้งหนี้/การชำระเงินในฐานข้อมูล และตรวจสอบผลตอบกลับจากผู้ให้บริการชำระเงิน"
      backHref="/admin/settings"
      backLabel="กลับหน้าตั้งค่า"
    />
  );
}
