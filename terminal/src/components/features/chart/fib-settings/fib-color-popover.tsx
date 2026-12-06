import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FIB_COLOR_PALETTE } from '@/lib/drawings/fib.types';
import { cn } from '@/lib/utils';

interface FibColorPopoverProps {
  color: string;
  disabled?: boolean;
  onChange: (hex: string) => void;
  ariaLabel?: string;
}

export function FibColorPopover({ color, disabled, onChange, ariaLabel = 'Pick color' }: FibColorPopoverProps) {
  const [open, setOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState(color);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setHexDraft(color); }, [color]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const toggle = () => {
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      const popW = 186;
      const popH = 166;
      const left = Math.max(8, Math.min(window.innerWidth - popW - 8, r.left - popW + r.width));
      const top = r.bottom + popH + 8 <= window.innerHeight ? r.bottom + 6 : Math.max(8, r.top - popH - 6);
      setPos({ top, left });
    }
    setOpen((v) => !v);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        onClick={toggle}
        className={cn(
          'flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[5px] border border-[#323232] bg-[#141414] p-[3px] transition-colors hover:border-[#555555] cursor-pointer',
          disabled && 'opacity-50',
        )}
      >
        <span className="h-full w-full rounded-[3px]" style={{ backgroundColor: color }} />
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            style={{ top: pos.top, left: pos.left }}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed z-[120] w-[186px] rounded-[7px] border border-[#343434] bg-[#141414] p-2.5 shadow-[0_18px_42px_rgba(0,0,0,0.92)]"
          >
            <div className="grid grid-cols-6 gap-1.5">
              {FIB_COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => { onChange(hex); setOpen(false); }}
                  className={cn(
                    'h-[21px] w-[21px] rounded-[3px] border transition-transform hover:scale-110 cursor-pointer',
                    color.toLowerCase() === hex ? 'border-white ring-1 ring-white/50' : 'border-white/15',
                  )}
                  style={{ backgroundColor: hex }}
                  aria-label={`Select color ${hex}`}
                />
              ))}
            </div>
            <div className="mt-2.5 flex items-center gap-1.5 border-t border-[#262626] pt-2">
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : '#ffffff'}
                onChange={(e) => onChange(e.target.value)}
                aria-label="Custom color"
                className="h-[24px] w-[26px] shrink-0 cursor-pointer rounded border border-[#333333] bg-transparent p-0"
              />
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => {
                  const v = e.target.value;
                  setHexDraft(v);
                  if (/^#[0-9a-fA-F]{6}$/.test(v.trim())) onChange(v.trim());
                }}
                onBlur={() => setHexDraft(color)}
                placeholder="#ffffff"
                className="h-[24px] min-w-0 flex-1 rounded-[4px] border border-[#2c2c2c] bg-[#0b0b0b] px-1.5 font-num text-[10.5px] uppercase text-ink outline-none focus:border-[#2962ff]"
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
