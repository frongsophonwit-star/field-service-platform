import React, { useEffect, useState } from 'react';
import { Plus, FileDown, FileSpreadsheet, Printer, Edit3, Trash2, Lock, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  createMaintenanceReport,
  updateMaintenanceReport,
  deleteMaintenanceReport,
} from '../services/firestoreService';
import { ConfirmDialog } from './ConfirmDialog';
import type { MaintenanceReport, ReportType, WorkStatus } from '../types/engineering';

interface MaintenanceReportsViewProps {
  uid: string;
  technicianDefault: string;
  isAdmin: boolean;
  reports: MaintenanceReport[];
  loading: boolean;
  initialDraft?: {
    equipmentName: string;
    reportedSymptom: string;
    inspectionFindings: string;
    rootCause: string;
    correctiveAction: string;
    recommendations: string;
  } | null;
  onClearDraft: () => void;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const REPORT_TYPES: ReportType[] = [
  'Maintenance Report',
  'PM Report',
  'CM Report',
  'Inspection Report',
  'Troubleshooting Report',
  'Repair History',
];

const WORK_STATUSES: WorkStatus[] = ['Open', 'In Progress', 'Pending Parts', 'Verified Completed', 'Closed'];

export function MaintenanceReportsView({
  uid,
  technicianDefault,
  isAdmin,
  reports,
  loading,
  initialDraft,
  onClearDraft,
  onRefresh,
  onNotify,
}: MaintenanceReportsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<MaintenanceReport | null>(null);
  const [printTarget, setPrintTarget] = useState<MaintenanceReport | null>(null);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MaintenanceReport | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [saving, setSaving] = useState(false);

  const [reportType, setReportType] = useState<ReportType>('Maintenance Report');
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));
  const [location, setLocation] = useState('');
  const [technicianName, setTechnicianName] = useState(technicianDefault);
  const [equipmentName, setEquipmentName] = useState('');
  const [equipmentModel, setEquipmentModel] = useState('');
  const [reportedSymptom, setReportedSymptom] = useState('');
  const [inspectionFindings, setInspectionFindings] = useState('');
  const [rootCause, setRootCause] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [testResults, setTestResults] = useState('');
  const [workStatus, setWorkStatus] = useState<WorkStatus>('Open');
  const [recommendations, setRecommendations] = useState('');

  useEffect(() => {
    if (initialDraft) {
      setEditing(null);
      setReportType('Troubleshooting Report');
      setReportDate(new Date().toISOString().slice(0, 10));
      setTechnicianName(technicianDefault);
      setEquipmentName(initialDraft.equipmentName);
      setReportedSymptom(initialDraft.reportedSymptom);
      setInspectionFindings(initialDraft.inspectionFindings);
      setRootCause(initialDraft.rootCause);
      setCorrectiveAction(initialDraft.correctiveAction);
      setRecommendations(initialDraft.recommendations);
      setTestResults('');
      setWorkStatus('In Progress');
      setShowForm(true);
      onClearDraft();
    }
  }, [initialDraft, onClearDraft, technicianDefault]);

  const resetForm = () => {
    setEditing(null);
    setReportType('Maintenance Report');
    setReportDate(new Date().toISOString().slice(0, 10));
    setLocation('');
    setTechnicianName(technicianDefault);
    setEquipmentName('');
    setEquipmentModel('');
    setReportedSymptom('');
    setInspectionFindings('');
    setRootCause('');
    setCorrectiveAction('');
    setTestResults('');
    setWorkStatus('Open');
    setRecommendations('');
  };

  const openEdit = (r: MaintenanceReport) => {
    setEditing(r);
    setReportType(r.reportType);
    setReportDate(r.reportDate);
    setLocation(r.location);
    setTechnicianName(r.technicianName);
    setEquipmentName(r.equipmentName);
    setEquipmentModel(r.equipmentModel);
    setReportedSymptom(r.reportedSymptom);
    setInspectionFindings(r.inspectionFindings);
    setRootCause(r.rootCause);
    setCorrectiveAction(r.correctiveAction);
    setTestResults(r.testResults);
    setWorkStatus(r.workStatus);
    setRecommendations(r.recommendations);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!location.trim() || !technicianName.trim() || !equipmentName.trim()) {
      onNotify('กรุณากรอกสถานที่ ผู้ปฏิบัติงาน และชื่ออุปกรณ์', 'error');
      return;
    }
    // Part 14 Anti-fabrication check: prevent marking Verified Completed / Closed without actual test results
    if ((workStatus === 'Verified Completed' || workStatus === 'Closed') && !testResults.trim()) {
      onNotify('ห้ามระบุสถานะซ่อมสำเร็จ (Verified Completed / Closed) โดยไม่มีข้อมูลผลการทดสอบยืนยัน', 'error');
      return;
    }

    setSaving(true);
    const payload = {
      reportType,
      reportDate,
      location: location.trim(),
      technicianName: technicianName.trim(),
      equipmentName: equipmentName.trim(),
      equipmentModel: equipmentModel.trim(),
      reportedSymptom: reportedSymptom.trim(),
      inspectionFindings: inspectionFindings.trim(),
      rootCause: rootCause.trim(),
      correctiveAction: correctiveAction.trim(),
      testResults: testResults.trim(),
      workStatus,
      recommendations: recommendations.trim(),
    };

    try {
      if (editing) {
        await updateMaintenanceReport(editing.reportId, payload);
        onNotify('อัปเดตรายงานซ่อมบำรุงแล้ว', 'success');
      } else {
        await createMaintenanceReport(uid, payload);
        onNotify('บันทึกรายงานซ่อมบำรุงลงฐานข้อมูลแล้ว', 'success');
      }
      resetForm();
      setShowForm(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกรายงานไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportToExcel = (items: MaintenanceReport[], filename: string) => {
    const rows = items.map((r) => ({
      Report_ID: r.reportId,
      Type: r.reportType,
      Date: r.reportDate,
      Location: r.location,
      Technician: r.technicianName,
      Equipment: r.equipmentName,
      Model: r.equipmentModel,
      Reported_Symptom: r.reportedSymptom,
      Inspection_Findings: r.inspectionFindings,
      Root_Cause: r.rootCause,
      Corrective_Action: r.correctiveAction,
      Test_Results: r.testResults,
      Work_Status: r.workStatus,
      Recommendations: r.recommendations,
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'MaintenanceReports');
    XLSX.writeFile(wb, filename);
    onNotify(`ส่งออกไฟล์ Excel (${filename}) เรียบร้อยแล้ว`, 'success');
  };

  const exportToPdf = (r: MaintenanceReport) => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    let y = 48;
    const addBlock = (label: string, content: string) => {
      if (y > 760) {
        doc.addPage();
        y = 48;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(label, 44, y);
      y += 14;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      const lines = doc.splitTextToSize(content || '-', 505);
      doc.text(lines, 44, y);
      y += lines.length * 14 + 10;
    };

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(`ENGINEERING AI ASSISTANT — ${r.reportType.toUpperCase()}`, 44, y);
    y += 22;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Report ID: ${r.reportId} | Date: ${r.reportDate} | Status: ${r.workStatus}`, 44, y);
    y += 22;

    addBlock('Location', r.location);
    addBlock('Technician / Operator', r.technicianName);
    addBlock('Equipment & Model', `${r.equipmentName} ${r.equipmentModel ? `(${r.equipmentModel})` : ''}`);
    addBlock('Reported Symptom', r.reportedSymptom);
    addBlock('Inspection Findings', r.inspectionFindings);
    addBlock('Root Cause', r.rootCause);
    addBlock('Corrective Action', r.correctiveAction);
    addBlock('Post-Repair Test Results', r.testResults);
    addBlock('Recommendations', r.recommendations);

    doc.save(`${r.reportId}_${r.reportDate}.pdf`);
    onNotify('ส่งออกรายงาน PDF เรียบร้อยแล้ว (แนะนำใช้ปุ่ม Print สำหรับเอกสารภาษาไทยเต็มรูปแบบ)', 'success');
  };

  const handleOpenThaiPdfPreview = (r: MaintenanceReport) => {
    setPrintTarget(r);
    setShowPrintPreview(true);
  };

  const triggerBrowserPrintToPdf = () => {
    setTimeout(() => {
      window.print();
    }, 100);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMaintenanceReport(deleteTarget.reportId, deleteTarget.equipmentName);
      onNotify('ลบรายงานซ่อมบำรุงแล้ว', 'success');
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบรายงานไม่สำเร็จ', 'error');
    }
  };

  const filtered = reports.filter((r) => (statusFilter === 'ALL' ? true : r.workStatus === statusFilter));

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Maintenance & Inspection Reports</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            จัดทำและจัดเก็บรายงาน PM, CM, Inspection, Troubleshooting และ Repair History พร้อมส่งออก Excel, PDF และพิมพ์หน้างาน
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportToExcel(filtered, `maintenance_reports_${new Date().toISOString().slice(0, 10)}.xlsx`)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            ส่งออก Excel ทั้งหมด
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            สร้างรายงานใหม่
          </button>
        </div>
      </div>

      {/* Report Form */}
      {showForm && (
        <form onSubmit={handleSave} className="no-print bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              {editing ? `แก้ไขรายงาน (${editing.reportId})` : 'บันทึกรายงานซ่อมบำรุง / ตรวจสอบใหม่'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="p-1.5 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ประเภทรายงาน</label>
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as ReportType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {REPORT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">วันที่ปฏิบัติงาน *</label>
              <input
                type="date"
                required
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">สถานที่ / อาคาร / โซน *</label>
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="เช่น ห้อง Chiller Plant ชั้น B1"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ผู้ปฏิบัติงาน *</label>
              <input
                type="text"
                required
                value={technicianName}
                onChange={(e) => setTechnicianName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ชื่ออุปกรณ์ *</label>
              <input
                type="text"
                required
                value={equipmentName}
                onChange={(e) => setEquipmentName(e.target.value)}
                placeholder="เช่น ปั๊มน้ำ Chilled Water Pump #2"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">รุ่น / Serial No.</label>
              <input
                type="text"
                value={equipmentModel}
                onChange={(e) => setEquipmentModel(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">สถานะงาน (Work Status)</label>
              <select
                value={workStatus}
                onChange={(e) => setWorkStatus(e.target.value as WorkStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {WORK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">อาการที่ได้รับแจ้ง</label>
              <textarea
                rows={3}
                value={reportedSymptom}
                onChange={(e) => setReportedSymptom(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ผลการตรวจสอบและค่าตรวจวัดจริง</label>
              <textarea
                rows={3}
                value={inspectionFindings}
                onChange={(e) => setInspectionFindings(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">สาเหตุที่ตรวจพบ (Root Cause)</label>
              <textarea
                rows={3}
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">การแก้ไขที่ได้ดำเนินการจริง</label>
              <textarea
                rows={3}
                value={correctiveAction}
                onChange={(e) => setCorrectiveAction(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ผลการทดสอบยืนยันหลังซ่อม (จำเป็นเมื่อปิดงาน)
              </label>
              <textarea
                rows={2}
                value={testResults}
                onChange={(e) => setTestResults(e.target.value)}
                placeholder="เช่น เดินเครื่องทดสอบโหลดเต็ม 30 นาที กระแส L1/L2/L3 = 18.2/18.1/18.3A อุณหภูมิแบริ่ง 48°C ปกติ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ข้อเสนอแนะเพิ่มเติม</label>
              <textarea
                rows={2}
                value={recommendations}
                onChange={(e) => setRecommendations(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <p className="text-xs text-slate-500">
              หมายเหตุ: รายงานที่มีสถานะ Closed จะถูกล็อกการแก้ไขโดยกฎความปลอดภัยฐานข้อมูล (เฉพาะ Administrator เท่านั้นที่แก้ไขได้)
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  resetForm();
                }}
                className="px-4 py-2 text-sm font-medium border border-slate-300 text-slate-700 rounded-lg"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกรายงาน'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="no-print flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {['ALL', ...WORK_STATUSES].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {st === 'ALL' ? `ทั้งหมด (${reports.length})` : st}
          </button>
        ))}
      </div>

      {/* Reports History List */}
      <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">กำลังโหลดประวัติรายงาน...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-600">ไม่พบรายงานซ่อมบำรุงในหมวดนี้</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filtered.map((r) => {
              const isLocked = r.workStatus === 'Closed' && !isAdmin;
              return (
                <div key={r.reportId} className="p-5 hover:bg-slate-50/70 transition-colors">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">{r.equipmentName}</h3>
                        {r.equipmentModel && (
                          <span className="text-xs font-mono text-slate-500">({r.equipmentModel})</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {r.reportType} · วันที่ <span className="font-mono tabular-nums">{r.reportDate}</span> ·{' '}
                        {r.location} · ผู้ปฏิบัติงาน: {r.technicianName} · สถานะ:{' '}
                        <span className="font-mono font-semibold text-slate-900">{r.workStatus}</span>
                        {r.workStatus === 'Closed' && <Lock className="inline w-3 h-3 ml-1 text-slate-500" />}
                      </p>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        <span className="font-medium text-slate-900">อาการ:</span> {r.reportedSymptom || '-'} |{' '}
                        <span className="font-medium text-slate-900">สาเหตุ:</span> {r.rootCause || '-'}
                      </p>
                      {r.testResults && (
                        <p className="text-xs text-emerald-800">
                          <span className="font-medium">ผลทดสอบหลังซ่อม:</span> {r.testResults}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenThaiPdfPreview(r)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg min-h-[36px]"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        บันทึกเป็น PDF ภาษาไทย (Print to PDF)
                      </button>
                      <button
                        type="button"
                        onClick={() => exportToPdf(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-white min-h-[36px]"
                        title="ดาวน์โหลดไฟล์ PDF ด่วน (เหมาะสำหรับข้อความภาษาอังกฤษ/ตัวเลข)"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        Quick PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => exportToExcel([r], `${r.reportId}.xlsx`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-white"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        Excel
                      </button>
                      {!isLocked && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-white"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            แก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-red-200 text-red-700 rounded-lg hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            ลบ
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive A4 Thai Print-to-PDF Preview Modal (Screen Only) */}
      {showPrintPreview && printTarget && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="ตัวอย่างเอกสารรายงานซ่อมบำรุง A4 ภาษาไทย"
        >
          <div className="w-full max-w-4xl max-h-[94vh] bg-slate-100 rounded-2xl border border-slate-300 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                  เอกสารรายงานซ่อมบำรุง A4 ภาษาไทย (Print to PDF)
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                  กดปุ่ม &ldquo;สั่งพิมพ์ / บันทึกเป็น PDF&rdquo; แล้วเลือกปลายทางเป็น Save as PDF เพื่อรักษาฟอนต์และสระภาษาไทยให้สมบูรณ์ 100%
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={triggerBrowserPrintToPdf}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg min-h-[40px]"
                >
                  <Printer className="w-4 h-4" />
                  สั่งพิมพ์ / บันทึกเป็น PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintPreview(false)}
                  className="p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 min-w-[40px] min-h-[40px] flex items-center justify-center"
                  aria-label="ปิดตัวอย่างเอกสาร"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-8 flex justify-center">
              <div className="w-full max-w-[794px] bg-white border border-slate-300 shadow-sm p-6 sm:p-10 text-slate-900">
                <ThaiA4MaintenanceSheet report={printTarget} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Clean A4 Print Layout (Rendered directly when window.print() fires) */}
      {printTarget && (
        <div className="hidden print-only bg-white text-slate-900">
          <ThaiA4MaintenanceSheet report={printTarget} />
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบรายงานซ่อมบำรุง"
        description={`ต้องการลบรายงานของ "${deleteTarget?.equipmentName}" (${deleteTarget?.reportDate}) หรือไม่?`}
        confirmLabel="ลบรายงาน"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

const STATUS_THAI_LABELS: Record<WorkStatus, string> = {
  Open: 'เปิดใบงาน (Open)',
  'In Progress': 'กำลังดำเนินการ (In Progress)',
  'Pending Parts': 'รออะไหล่ (Pending Parts)',
  'Verified Completed': 'ซ่อมเสร็จและทดสอบยืนยันแล้ว (Verified Completed)',
  Closed: 'ปิดใบงานสมบูรณ์ (Closed)',
};

function ThaiA4MaintenanceSheet({ report }: { report: MaintenanceReport }) {
  const detailRows: Array<{ label: string; value: string }> = [
    { label: '1. อาการที่ได้รับแจ้ง (Reported Symptom)', value: report.reportedSymptom || '-' },
    { label: '2. ผลการตรวจสอบและค่าตรวจวัดจริง (Inspection Findings)', value: report.inspectionFindings || '-' },
    { label: '3. สาเหตุที่ตรวจพบ (Root Cause)', value: report.rootCause || '-' },
    { label: '4. การแก้ไขที่ได้ดำเนินการจริง (Corrective Action)', value: report.correctiveAction || '-' },
    { label: '5. ผลการทดสอบยืนยันหลังซ่อม (Post-Repair Verification)', value: report.testResults || '-' },
    { label: '6. ข้อเสนอแนะเพิ่มเติม (Recommendations)', value: report.recommendations || '-' },
  ];

  return (
    <article className="space-y-5 text-slate-900 leading-relaxed">
      {/* Official A4 Document Header */}
      <header className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
            EngHelper · Engineering Maintenance Documentation
          </p>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
            ใบรายงานการตรวจสอบและซ่อมบำรุง ({report.reportType})
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            เอกสารบันทึกข้อมูลงานวิศวกรรมและซ่อมบำรุงหน้างาน (A4 Standard Form)
          </p>
        </div>
        <div className="border border-slate-300 rounded-lg px-3 py-2 text-xs bg-slate-50 shrink-0 space-y-0.5">
          <p>
            <span className="text-slate-500">เลขที่เอกสาร:</span>{' '}
            <span className="font-mono font-semibold">{report.reportId}</span>
          </p>
          <p>
            <span className="text-slate-500">วันที่ปฏิบัติงาน:</span>{' '}
            <span className="font-mono tabular-nums font-semibold">{report.reportDate}</span>
          </p>
          <p>
            <span className="text-slate-500">สถานะงาน:</span>{' '}
            <span className="font-semibold">{STATUS_THAI_LABELS[report.workStatus] || report.workStatus}</span>
          </p>
        </div>
      </header>

      {/* Equipment & Site Metadata Table */}
      <section>
        <h2 className="text-xs font-bold text-slate-900 mb-2">ข้อมูลสถานที่และอุปกรณ์ (Site &amp; Equipment Information)</h2>
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <tbody>
            <tr>
              <th className="w-[22%] bg-slate-100 border border-slate-400 px-3 py-2 text-left font-semibold">
                สถานที่ / อาคาร / โซน
              </th>
              <td className="w-[28%] border border-slate-400 px-3 py-2">{report.location || '-'}</td>
              <th className="w-[22%] bg-slate-100 border border-slate-400 px-3 py-2 text-left font-semibold">
                ผู้ปฏิบัติงาน / ช่างเทคนิค
              </th>
              <td className="w-[28%] border border-slate-400 px-3 py-2">{report.technicianName || '-'}</td>
            </tr>
            <tr>
              <th className="bg-slate-100 border border-slate-400 px-3 py-2 text-left font-semibold">
                ชื่ออุปกรณ์ / เครื่องจักร
              </th>
              <td className="border border-slate-400 px-3 py-2 font-semibold">{report.equipmentName || '-'}</td>
              <th className="bg-slate-100 border border-slate-400 px-3 py-2 text-left font-semibold">
                รุ่น / Serial No.
              </th>
              <td className="border border-slate-400 px-3 py-2 font-mono">{report.equipmentModel || '-'}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* Inspection & Repair Findings Table */}
      <section>
        <h2 className="text-xs font-bold text-slate-900 mb-2">
          รายละเอียดการตรวจเช็ก การแก้ไข และผลการทดสอบ (Inspection &amp; Maintenance Details)
        </h2>
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead>
            <tr className="bg-slate-100">
              <th className="w-[34%] border border-slate-400 px-3 py-2 text-left font-semibold">
                หัวข้อการดำเนินงาน
              </th>
              <th className="border border-slate-400 px-3 py-2 text-left font-semibold">
                รายละเอียด / ค่าตรวจวัดหน้างาน
              </th>
            </tr>
          </thead>
          <tbody>
            {detailRows.map((row) => (
              <tr key={row.label} className="align-top break-inside-avoid">
                <th className="border border-slate-400 px-3 py-2.5 text-left font-semibold bg-slate-50/70">
                  {row.label}
                </th>
                <td className="border border-slate-400 px-3 py-2.5 whitespace-pre-wrap leading-relaxed">
                  {row.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Official 3-Column Signature Block */}
      <section className="pt-6 break-inside-avoid">
        <div className="grid grid-cols-3 gap-4 text-center text-xs">
          <div className="border border-slate-300 rounded-lg p-3.5 space-y-6">
            <p className="font-semibold text-slate-800">ผู้ปฏิบัติงาน / ช่างเทคนิค</p>
            <div className="space-y-1.5 pt-4">
              <p className="text-slate-500">ลงชื่อ .............................................</p>
              <p className="font-medium text-slate-900">({report.technicianName || '.............................................'})</p>
              <p className="text-[11px] text-slate-500">วันที่ {report.reportDate}</p>
            </div>
          </div>

          <div className="border border-slate-300 rounded-lg p-3.5 space-y-6">
            <p className="font-semibold text-slate-800">ผู้ตรวจสอบ / วิศวกรควบคุมงาน</p>
            <div className="space-y-1.5 pt-4">
              <p className="text-slate-500">ลงชื่อ .............................................</p>
              <p className="text-slate-600">(.............................................)</p>
              <p className="text-[11px] text-slate-500">วันที่ ......... / ......... / ...........</p>
            </div>
          </div>

          <div className="border border-slate-300 rounded-lg p-3.5 space-y-6">
            <p className="font-semibold text-slate-800">ผู้ตรวจรับงาน / เจ้าของพื้นที่</p>
            <div className="space-y-1.5 pt-4">
              <p className="text-slate-500">ลงชื่อ .............................................</p>
              <p className="text-slate-600">(.............................................)</p>
              <p className="text-[11px] text-slate-500">วันที่ ......... / ......... / ...........</p>
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}
