import { openExternalReleaseUrl } from '@/lib/updates/updater-client';
import type { ChangelogBlock, InlineToken } from '@/lib/updates/changelog-utils';

interface ChangelogContentViewProps {
  blocks: ChangelogBlock[];
}

export function ChangelogContentView({ blocks }: ChangelogContentViewProps) {
  if (blocks.length === 0) {
    return (
      <p className="text-[11px] text-ink-muted">
        No changelog text was attached to this release. Open the GitHub release page above for commit details.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {blocks.map((block, idx) => (
        <ChangelogBlockRow key={idx} block={block} />
      ))}
    </div>
  );
}

function ChangelogBlockRow({ block }: { block: ChangelogBlock }) {
  if (block.kind === 'rule') return <hr className="my-0.5 border-line-muted" />;
  if (block.kind === 'heading') {
    const cls =
      block.level === 1
        ? 'text-[12.5px] font-semibold text-ink'
        : block.level === 2
          ? 'mt-1 text-[11.5px] font-semibold text-ink'
          : 'text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary';
    return <h3 className={cls}><InlineTokensView tokens={block.tokens} /></h3>;
  }
  if (block.kind === 'bullet') {
    return (
      <div className="flex items-start gap-2 pl-1">
        <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink-muted" />
        <span className="min-w-0 flex-1"><InlineTokensView tokens={block.tokens} /></span>
      </div>
    );
  }
  if (block.kind === 'ordered') {
    return (
      <div className="flex items-start gap-2 pl-1">
        <span className="shrink-0 font-num text-[10px] text-ink-muted">{block.marker}</span>
        <span className="min-w-0 flex-1"><InlineTokensView tokens={block.tokens} /></span>
      </div>
    );
  }
  if (block.kind === 'quote') {
    return (
      <div className="border-l-2 border-line-focus pl-2.5 text-[10.5px] text-ink-muted">
        <InlineTokensView tokens={block.tokens} />
      </div>
    );
  }
  return <p><InlineTokensView tokens={block.tokens} /></p>;
}

function InlineTokensView({ tokens }: { tokens: InlineToken[] }) {
  return (
    <>
      {tokens.map((tok, i) => {
        if (tok.kind === 'bold') return <strong key={i} className="font-semibold text-ink">{tok.text}</strong>;
        if (tok.kind === 'code') return <code key={i} className="rounded-[3px] border border-line bg-surface px-1 py-0.2 font-num text-[10px] text-ink">{tok.text}</code>;
        if (tok.kind === 'link') {
          return (
            <button key={i} type="button" onClick={() => void openExternalReleaseUrl(tok.href)} className="underline decoration-line-focus underline-offset-2 text-ink hover:text-white cursor-pointer">
              {tok.label}
            </button>
          );
        }
        return <span key={i}>{tok.text}</span>;
      })}
    </>
  );
}
