import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  getAiBrandIconSpec,
  isAiIconUrlFailed,
  markAiIconUrlFailed,
  resolveAiBrand,
} from '@/lib/chat/ai-model-meta';
import { cn } from '@/lib/utils';
import type { AiProviderId } from '@/lib/chat/chat.types';

interface AiModelAvatarProps {
  model?: string;
  provider?: AiProviderId;
  size?: 'xs' | 'sm' | 'md';
  /** Set true when rendered directly on a light/white surface (keeps monochrome logos dark instead of white). */
  onLightBg?: boolean;
  /** Render bare icon without circular container pill (ideal inside compact buttons). */
  bare?: boolean;
  className?: string;
}

const PILL_SIZE = {
  xs: 'h-4 w-4',
  sm: 'h-[18px] w-[18px]',
  md: 'h-5 w-5',
} as const;

const IMG_SIZE = {
  xs: 'h-3 w-3',
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
} as const;

/** Fetches official AI product SVG logos from jsDelivr with instant offline fallback. */
export function AiModelAvatar({
  model,
  provider,
  size = 'sm',
  onLightBg = false,
  bare = false,
  className,
}: AiModelAvatarProps) {
  const brand = resolveAiBrand(model, provider);
  const spec = getAiBrandIconSpec(brand);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const firstValid = spec.urls.findIndex((u) => !isAiIconUrlFailed(u));
    setIdx(firstValid >= 0 ? firstValid : spec.urls.length);
  }, [brand, spec.urls.length]);

  const activeUrl = idx < spec.urls.length ? spec.urls[idx] : null;
  const imgCls = cn(
    IMG_SIZE[size],
    'shrink-0 object-contain select-none',
    spec.monochrome && !onLightBg && 'brightness-0 invert',
    spec.monochrome && onLightBg && 'brightness-0',
  );

  const inner = activeUrl ? (
    <img
      src={activeUrl}
      alt=""
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => {
        markAiIconUrlFailed(activeUrl);
        setIdx((cur) => {
          let next = cur + 1;
          while (next < spec.urls.length && isAiIconUrlFailed(spec.urls[next])) next += 1;
          return next;
        });
      }}
      className={imgCls}
    />
  ) : (
    <Sparkles
      className={cn(IMG_SIZE[size], 'shrink-0')}
      style={{ color: onLightBg ? '#18181b' : spec.accent }}
    />
  );

  if (bare) {
    return (
      <span aria-hidden="true" className={cn('inline-flex shrink-0 items-center justify-center', className)}>
        {inner}
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border',
        onLightBg ? 'border-black/15 bg-black/5' : 'border-white/12 bg-[#141414]',
        PILL_SIZE[size],
        className,
      )}
    >
      {inner}
    </span>
  );
}
