import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function TomvisVendorConsolePage() {
  return (
    <FeatureUnavailable
      title="Developer / Vendor Console"
      description="คอนโซลผู้พัฒนาถูกปิดจาก Production เพราะหน้าเดิมตรวจรหัสผ่านในเบราว์เซอร์และมีข้อมูลรหัสผ่านฝังอยู่ในโค้ด"
      detail="หากต้องใช้เครื่องมือผู้พัฒนา ให้สร้างบัญชีผู้ดูแลสูงสุดในฐานข้อมูล ใช้การยืนยันตัวตนฝั่งเซิร์ฟเวอร์ และเพิ่มสิทธิ์เฉพาะ SUPER_ADMIN ก่อนพัฒนาใหม่"
      backHref="/login"
      backLabel="ไปหน้าเข้าสู่ระบบ"
    />
  );
}
