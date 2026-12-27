import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function SignupPage() {
  return (
    <FeatureUnavailable
      title="การสมัครใช้งานออนไลน์"
      description="ระบบยังไม่เปิดรับสมัครและสร้างองค์กรอัตโนมัติจากหน้าเว็บ ผู้ดูแลระบบต้องสร้างบัญชีและกำหนดสิทธิ์ผ่านช่องทางที่ได้รับอนุมัติ"
      detail="หน้าเดิมสร้างรหัสผู้เช่าและใบอนุญาตบนเบราว์เซอร์โดยไม่ได้บันทึกข้อมูลจริง จึงถูกปิดเพื่อความปลอดภัย"
      backHref="/login"
      backLabel="ไปหน้าเข้าสู่ระบบ"
    />
  );
}
