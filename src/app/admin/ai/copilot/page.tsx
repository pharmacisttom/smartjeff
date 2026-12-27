import FeatureUnavailable from "@/components/shared/FeatureUnavailable";

export default function AICopilotStudioPage() {
  return (
    <FeatureUnavailable
      title="AI Copilot Console"
      description="ยังไม่ได้เชื่อมต่อโมเดล AI หรือคลังเอกสารขององค์กร หน้าจอเดิมไม่ได้ส่งคำถามหรือบันทึกคำตอบใด ๆ"
      detail="ต้องมีข้อตกลงการประมวลผลข้อมูล การควบคุมสิทธิ์ และการทดสอบคุณภาพก่อนเปิดใช้"
    />
  );
}
