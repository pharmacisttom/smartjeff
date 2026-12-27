import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function ApiKeysManagementPage() {
  return (
    <FeatureUnavailable
      title="จัดการ API Keys"
      description="ยังไม่มี API สำหรับสร้าง รายการ และเพิกถอนคีย์จากฐานข้อมูล หน้าเดิมเก็บรายการจำลองไว้ในเบราว์เซอร์เท่านั้น"
      detail="ระบบตรวจสอบคีย์เดิมยังใช้งานฝั่งเซิร์ฟเวอร์ แต่การออกและเพิกถอนคีย์ต้องมีสิทธิ์ การเก็บเฉพาะ hash และบันทึกตรวจสอบก่อนเปิดหน้าจัดการ"
      backHref="/admin/dashboard"
      backLabel="กลับแดชบอร์ด"
    />
  );
}
