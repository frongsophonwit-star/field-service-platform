import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { useInlineEdit } from '../contexts/InlineEditContext';

type EditableTag = 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'div';

export interface EditableTextProps {
  id: string;
  defaultValue: string;
  as?: EditableTag;
  multiline?: boolean;
  className?: string;
  placeholder?: string;
}

export function EditableText({
  id,
  defaultValue,
  as = 'span',
  multiline,
  className = '',
  placeholder,
}: EditableTextProps) {
  const { isOwnerMode, getText, setText, resetText, hasTextOverride } =
    useInlineEdit();
  const currentValue = getText(id, defaultValue);
  const isOverridden = hasTextOverride(id);

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(currentValue);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOwnerMode && isEditing) {
      setIsEditing(false);
    }
  }, [isOwnerMode, isEditing]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const Tag = as;

  // Non-owner mode: 100% plain text — no border, no icon, no cursor-pointer
  if (!isOwnerMode) {
    return <Tag className={className}>{currentValue}</Tag>;
  }

  const useTextarea =
    multiline ?? (currentValue.length > 55 || currentValue.includes('\n'));

  const handleOpenEdit = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDraft(currentValue);
    setErrorMsg(null);
    setIsEditing(true);
  };

  const handleSave = (e?: MouseEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    const result = setText(id, draft);
    if (!result.ok) {
      setErrorMsg(
        result.quotaExceeded
          ? 'พื้นที่จัดเก็บบนอุปกรณ์เต็ม ไม่สามารถบันทึกข้อความได้'
          : result.error || 'บันทึกไม่สำเร็จ'
      );
      return;
    }
    setErrorMsg(null);
    setIsEditing(false);
  };

  const handleCancel = (e?: MouseEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    setDraft(currentValue);
    setErrorMsg(null);
    setIsEditing(false);
  };

  const handleReset = (e?: MouseEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    resetText(id);
    setDraft(defaultValue);
    setErrorMsg(null);
    setIsEditing(false);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      handleCancel();
    } else if (e.key === 'Enter' && !useTextarea) {
      e.preventDefault();
      handleSave();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && useTextarea) {
      e.preventDefault();
      handleSave();
    }
  };

  if (isEditing) {
    return (
      <span
        data-testid={`inline-editor-${id}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onMouseDown={(e) => e.stopPropagation()}
        className="inline-flex flex-col gap-1.5 w-full max-w-full min-w-[200px] p-2 rounded-lg bg-white text-slate-900 border-2 border-amber-500 shadow-lg z-30 relative font-sans font-normal text-left align-middle"
      >
        {useTextarea ? (
          <textarea
            ref={(el) => {
              inputRef.current = el;
            }}
            value={draft}
            rows={Math.min(6, Math.max(2, Math.ceil(draft.length / 48)))}
            placeholder={placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            className="w-full text-sm leading-relaxed text-slate-900 bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-600 resize-y"
          />
        ) : (
          <input
            ref={(el) => {
              inputRef.current = el;
            }}
            type="text"
            value={draft}
            placeholder={placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            className="w-full text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-600"
          />
        )}

        {errorMsg && (
          <span className="text-[11px] font-medium text-red-700">{errorMsg}</span>
        )}

        <span className="flex flex-wrap items-center gap-1.5 text-xs">
          <span
            role="button"
            tabIndex={0}
            data-testid={`inline-save-${id}`}
            onClick={handleSave}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSave();
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer select-none"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>บันทึก</span>
          </span>

          <span
            role="button"
            tabIndex={0}
            data-testid={`inline-cancel-${id}`}
            onClick={handleCancel}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleCancel();
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer select-none"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ยกเลิก</span>
          </span>

          {isOverridden && (
            <span
              role="button"
              tabIndex={0}
              data-testid={`inline-reset-${id}`}
              onClick={handleReset}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleReset();
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-medium cursor-pointer select-none ml-auto"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>คืนค่าเดิม</span>
            </span>
          )}
        </span>
      </span>
    );
  }

  return (
    <Tag
      data-testid={`editable-text-${id}`}
      onClick={handleOpenEdit}
      title="แตะเพื่อแก้ไขข้อความนี้"
      className={`${className} border border-dashed border-amber-500/80 rounded px-1 -mx-1 hover:bg-amber-400/15 cursor-pointer transition-colors`}
    >
      {currentValue}
      <span
        aria-hidden="true"
        className="inline-block ml-1 text-[0.75em] align-middle opacity-90 select-none"
      >
        ✏️
      </span>
    </Tag>
  );
}
