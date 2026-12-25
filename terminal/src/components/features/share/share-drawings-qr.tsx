import { useMemo } from 'react';
import { QrCode } from 'lucide-react';
import { encode } from 'uqr';
import { MAX_QR_PAYLOAD_CHARS } from '@/lib/share/share-drawings-compact';

interface ShareDrawingsQrProps {
  code: string | null;
  drawingCount: number;
}

function buildQrSvgPath(data: boolean[][]): string {
  const parts: string[] = [];
  for (let y = 0; y < data.length; y += 1) {
    const row = data[y];
    let x = 0;
    while (x < row.length) {
      if (!row[x]) { x += 1; continue; }
      const start = x;
      while (x < row.length && row[x]) x += 1;
      parts.push(`M${start} ${y}h${x - start}v1h-${x - start}z`);
    }
  }
  return parts.join('');
}

export function ShareDrawingsQr({ code, drawingCount }: ShareDrawingsQrProps) {
  const qr = useMemo(() => {
    if (!code || drawingCount === 0 || code.length > MAX_QR_PAYLOAD_CHARS) return null;
    try {
      const encoded = encode(code, { ecc: 'L', border: 2 });
      return {
        size: encoded.size,
        path: buildQrSvgPath(encoded.data),
      };
    } catch {
      return null;
    }
  }, [code, drawingCount]);

  if (drawingCount === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-[6px] border border-dashed border-line-muted bg-surface-deep/45 px-3 py-5 text-center">
        <QrCode className="h-5 w-5 text-ink-muted/60" />
        <span className="text-[10px] text-ink-muted">Add drawings to generate an offline QR</span>
      </div>
    );
  }

  if (!code) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2.5 rounded-[6px] border border-line-muted bg-surface-deep/55 px-3 py-4">
        <div className="h-[248px] w-[248px] animate-pulse rounded-[10px] bg-elevated/75" />
        <div className="h-3 w-36 animate-pulse rounded bg-elevated/75" />
      </div>
    );
  }

  if (!qr) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-[6px] border border-line-muted bg-surface-deep/45 px-4 py-5 text-center">
        <QrCode className="h-5 w-5 text-ink-muted/70" />
        <span className="text-[10.5px] font-medium text-ink-secondary">Setup too dense for QR</span>
        <span className="text-[9.5px] text-ink-muted">
          Use Copy Code or Save .json instead ({code.length.toLocaleString()} chars)
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2.5 rounded-[6px] border border-line-muted bg-surface-deep/55 px-3 py-4">
      <div className="rounded-[10px] bg-white p-3 shadow-md">
        <svg
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          shapeRendering="crispEdges"
          role="img"
          aria-label={`Offline QR code for ${drawingCount} chart drawings`}
          className="h-[224px] w-[224px]"
        >
          <rect width={qr.size} height={qr.size} fill="#ffffff" />
          <path d={qr.path} fill="#09090b" />
        </svg>
      </div>
      <span className="font-num text-[10px] text-ink-muted">
        Scan to import · Offline QR ({code.length} chars)
      </span>
    </div>
  );
}
