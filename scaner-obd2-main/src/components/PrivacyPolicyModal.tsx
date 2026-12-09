import { ShieldCheck, X } from 'lucide-react';

interface PrivacyPolicyModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyPolicyModal({ open, onClose }: PrivacyPolicyModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-6 space-y-4">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-500 shrink-0" />
            <h2
              id="privacy-modal-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              นโยบายความเป็นส่วนตัวและการเข้าถึงอุปกรณ์ (Privacy Policy)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <p>
            <strong>MotoDiag ECU</strong> ให้ความสำคัญกับความเป็นส่วนตัวของผู้ใช้งานและข้อมูลรถลูกค้าในอู่ซ่อม
            เอกสารนี้อธิบายข้อมูลที่แอปใช้งานตามข้อกำหนดของ Google Play Store:
          </p>

          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              1. การเข้าถึง Bluetooth และ USB Serial
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              แอปขอสิทธิ์เข้าถึง Web Bluetooth หรือ Web Serial เฉพาะเมื่อผู้ใช้กดปุ่มเชื่อมต่อด้วยตนเอง
              เพื่อสื่อสารส่งคำสั่ง OBD-II / K-Line กับอะแดปเตอร์ ELM327 หรือสายสแกนรถจักรยานยนต์เท่านั้น
              ไม่มีการสแกนหาอุปกรณ์เบื้องหลังหรือเก็บข้อมูลตำแหน่ง (Location) แต่อย่างใด
            </p>
          </div>

          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              2. ข้อมูลบัญชีและประวัติงานซ่อมบนคลาวด์ (ทางเลือก)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              ผู้ใช้งานสามารถใช้งานแอปได้ฟรีโดยไม่ต้องลงชื่อเข้าใช้ (ประวัติจะเก็บไว้เฉพาะในอุปกรณ์ของคุณ)
              หากผู้ใช้เลือกเข้าสู่ระบบด้วยบัญชี Google เพื่อซิงค์ประวัติรถข้ามเครื่อง แอปจะจัดเก็บเฉพาะรหัสบัญชีผู้ใช้
              ข้อมูลรุ่นรถ ป้ายทะเบียน/เลขตัวถัง รหัสโค้ด ECU และหมายเหตุช่างที่คุณบันทึกไว้บนฐานข้อมูล Firebase Firestore
              โดยจำกัดสิทธิ์ให้เข้าถึงได้เฉพาะเจ้าของบัญชีเท่านั้น
            </p>
          </div>

          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              3. การส่งออกและลบข้อมูล
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              ผู้ใช้สามารถส่งออกประวัติทั้งหมดเป็นไฟล์ CSV หรือสั่งลบรายการประวัติทีละรายการ/ทั้งหมดได้ทันทีในแท็บ
              "ประวัติซ่อม" และไม่มีการนำข้อมูลผู้ใช้ไปขายหรือส่งต่อให้บุคคลภายนอก
            </p>
          </div>

          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              4. ข้อจำกัดความรับผิดชอบด้านความปลอดภัย
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              การสแกน ลบโค้ด หรือสั่งทดสอบอุปกรณ์ (Actuator Test) ควรทำขณะจอดรถนิ่งในพื้นที่ปลอดภัยและปฏิบัติตามคู่มือซ่อมของผู้ผลิตรถจักรยานยนต์แต่ละรุ่น
            </p>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
          >
            รับทราบและปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
}
