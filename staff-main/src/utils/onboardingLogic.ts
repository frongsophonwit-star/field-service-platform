import { DEFAULT_COMPANY_BRANDING, type AppView, type CompanyBranding } from '../types';

export type OnboardingStepId = 'profile' | 'rbac' | 'first_item' | 'first_job';

export interface OnboardingChecklistStep {
  id: OnboardingStepId;
  order: number;
  title: string;
  description: string;
  actionLabel: string;
  targetView: AppView;
  completed: boolean;
}

export interface OnboardingChecklistInput {
  branding?: CompanyBranding | null;
  departmentsCount: number;
  employeesCount: number;
  productsCount: number;
  assetsCount: number;
  repairsCount: number;
}

export interface OnboardingChecklistSummary {
  steps: OnboardingChecklistStep[];
  completedCount: number;
  totalCount: number;
  percent: number;
  isAllDone: boolean;
  nextStep: OnboardingChecklistStep | null;
}

const ONBOARDING_DISMISS_STORAGE_PREFIX = 'galaxy_onboarding_dismissed_v1_';

function safeStorageKey(companyName?: string): string {
  const slug = String(companyName || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9ก-๙_-]+/g, '_')
    .slice(0, 60);
  return `${ONBOARDING_DISMISS_STORAGE_PREFIX}${slug || 'default'}`;
}

export function readOnboardingDismissed(companyName?: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(safeStorageKey(companyName)) === '1';
  } catch {
    return false;
  }
}

export function writeOnboardingDismissed(companyName: string | undefined, dismissed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const key = safeStorageKey(companyName);
    if (dismissed) {
      window.localStorage.setItem(key, '1');
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

/**
 * Evaluates live organization onboarding progress from real app state
 * (zero synthetic flags — every checkmark reflects actual saved configuration or data).
 */
export function evaluateOnboardingChecklist(
  input: OnboardingChecklistInput
): OnboardingChecklistSummary {
  const brand = input.branding || DEFAULT_COMPANY_BRANDING;
  const trimmedName = String(brand.companyName || '').trim();
  const hasCustomBranding =
    (Boolean(trimmedName) && trimmedName !== DEFAULT_COMPANY_BRANDING.companyName) ||
    Boolean(brand.companyAddress?.trim()) ||
    Boolean(brand.companyPhone?.trim()) ||
    Boolean(brand.logoUrl?.trim());

  const profileDone = hasCustomBranding || input.departmentsCount > 0;
  const rbacDone = input.employeesCount >= 2;
  const firstItemDone = input.productsCount > 0 || input.assetsCount > 0;
  const firstJobDone = input.repairsCount > 0;

  const steps: OnboardingChecklistStep[] = [
    {
      id: 'profile',
      order: 1,
      title: 'ตั้งค่าโปรไฟล์ทีมและไซต์งาน',
      description: 'กำหนดชื่อบริษัท โลโก้ สีธีม แผนก และแพ็กเกจโมดูลเสริมขององค์กร',
      actionLabel: profileDone ? 'แก้ไขโปรไฟล์' : 'ตั้งค่าองค์กร',
      targetView: 'settings',
      completed: profileDone,
    },
    {
      id: 'rbac',
      order: 2,
      title: 'เพิ่มทีมงานและกำหนดสิทธิ์ (RBAC)',
      description: 'สร้างบัญชีพนักงาน แยกบทบาท แอดมิน / หัวหน้างาน / ช่าง พร้อมรหัส PIN',
      actionLabel: rbacDone ? 'จัดการสิทธิ์ทีม' : 'เพิ่มทีมงาน',
      targetView: 'employees',
      completed: rbacDone,
    },
    {
      id: 'first_item',
      order: 3,
      title: 'เพิ่มอะไหล่หรือรายการเครื่องจักรแรก',
      description: 'ลงทะเบียนอะไหล่ในคลังหรือเครื่องจักรเพื่อใช้เบิก-ซ่อมและติดตามประวัติ',
      actionLabel: firstItemDone ? 'ดูคลังอะไหล่' : 'เพิ่มรายการแรก',
      targetView: 'strack',
      completed: firstItemDone,
    },
    {
      id: 'first_job',
      order: 4,
      title: 'ทดลองสร้างใบงานแจ้งซ่อมใบแรก',
      description: 'เปิดใบแจ้งซ่อม 1 รายการ เพื่อทดสอบขั้นตอนรับงาน ปิดงาน และแจ้งเตือน',
      actionLabel: firstJobDone ? 'สร้างใบงานเพิ่ม' : 'สร้างใบงานแรก',
      targetView: 'form',
      completed: firstJobDone,
    },
  ];

  const completedCount = steps.filter((s) => s.completed).length;
  const totalCount = steps.length;
  const percent = Math.round((completedCount / totalCount) * 100);
  const nextStep = steps.find((s) => !s.completed) || null;

  return {
    steps,
    completedCount,
    totalCount,
    percent,
    isAllDone: completedCount === totalCount,
    nextStep,
  };
}
