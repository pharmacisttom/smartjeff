import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function RoiPage() {
  return (
    <FeatureUnavailable
      title="คำนวณผลตอบแทนการลงทุน (ROI)"
      description="หน้าเดิมใช้ตัวเลขตัวอย่างเป็นค่าตั้งต้นและแสดงเป็นผลประหยัดจริง ระบบจึงปิดไว้จนกว่าจะคำนวณจากข้อมูลที่องค์กรยืนยันได้"
      detail="สามารถพัฒนาเป็นเครื่องคำนวณสมมติฐานที่แยกจากตัวเลขจริงได้ในรอบถัดไป โดยต้องระบุแหล่งที่มาของทุกค่าและไม่บันทึกเป็นผลการดำเนินงานจริง"
    />
  );
}
