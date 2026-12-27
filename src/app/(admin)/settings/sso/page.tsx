import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function SsoSettingsPage() {
  return (
    <FeatureUnavailable
      title="Single Sign-On (SSO)"
      description="ยังไม่ได้เชื่อมต่อ Azure AD, Google Workspace หรือ SAML 2.0 จริง ระบบจึงไม่บันทึกค่าหรือแจ้งว่าบันทึกสำเร็จ"
      detail="ต้องเพิ่มการยืนยันตัวตนด้วย OIDC/SAML ฝั่งเซิร์ฟเวอร์ การจัดเก็บผู้ให้บริการและสิทธิ์ผู้ใช้ และการทดสอบกับผู้ให้บริการจริงก่อนเปิดใช้งาน"
      backHref="/admin/settings"
      backLabel="กลับหน้าตั้งค่า"
    />
  );
}
