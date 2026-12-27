import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function EmployeeExpensesPage() {
  return (
    <FeatureUnavailable
      title="เบิกค่าใช้จ่าย"
      description="ระบบเบิกค่าใช้จ่ายยังไม่พร้อมใช้งานจริง คำขอที่กรอกจากหน้าจอเดิมไม่ถูกบันทึกหรือส่งถึงฝ่ายบุคคล"
      detail="กรุณาติดต่อฝ่ายบุคคลผ่านช่องทางที่องค์กรกำหนดจนกว่าระบบเบิกค่าใช้จ่ายจะเปิดใช้งาน"
      backHref="/check-in"
      backLabel="กลับหน้าลงเวลา"
    />
  );
}
