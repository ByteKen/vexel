import { describe, expect, it } from 'vitest';
import {
  sanitizeHttpUrl,
  splitMarkdownBlocks,
  stripLeakedToolMarkup,
  tokenizeInlineMarkdown,
} from '@/lib/chat/chat-markdown-utils';

describe('splitMarkdownBlocks', () => {
  it('parses GFM pipe tables with alignment and surrounding prose', () => {
    const md = [
      'Watchlist:',
      '| Ticker | Bias | Score |',
      '| :--- | :---: | ---: |',
      '| GOLD | Bearish | 82 |',
      '| EURUSD | Bullish | 64 |',
      'Summary below.',
    ].join('\n');

    const blocks = splitMarkdownBlocks(md);
    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toEqual({ kind: 'lines', lines: ['Watchlist:'] });
    expect(blocks[1]).toEqual({
      kind: 'table',
      headers: ['Ticker', 'Bias', 'Score'],
      alignments: ['left', 'center', 'right'],
      rows: [
        ['GOLD', 'Bearish', '82'],
        ['EURUSD', 'Bullish', '64'],
      ],
    });
    expect(blocks[2]).toEqual({ kind: 'lines', lines: ['Summary below.'] });
  });

  it('ignores stray pipe lines without a separator row', () => {
    const blocks = splitMarkdownBlocks('Price | High | Low\nNot a table');
    expect(blocks).toEqual([{ kind: 'lines', lines: ['Price | High | Low', 'Not a table'] }]);
  });

  it('strips leaked raw XML tool-call blocks from rendered assistant prose', () => {
    const raw = [
      'Validating the final code now.',
      '',
      '<atem:function_calls>',
      '<atem:invoke name="update_plan.update_plan">',
      '<atem:parameter name="focus">Done</atem:parameter>',
      '</atem:invoke>',
      '</atem:function_calls>',
    ].join('\n');
    expect(stripLeakedToolMarkup(raw)).toBe('Validating the final code now.');
    expect(splitMarkdownBlocks(raw)).toEqual([{ kind: 'lines', lines: ['Validating the final code now.'] }]);
  });
});

describe('tokenizeInlineMarkdown', () => {
  it('extracts markdown links and bare https URLs while trimming trailing punctuation', () => {
    const tokens = tokenizeInlineMarkdown(
      'See [Fed](https://www.federalreserve.gov) and https://www.bls.gov/news.release.',
    );
    expect(tokens).toContainEqual({
      kind: 'link',
      label: 'Fed',
      url: 'https://www.federalreserve.gov',
    });
    expect(tokens).toContainEqual({
      kind: 'link',
      label: 'https://www.bls.gov/news.release',
      url: 'https://www.bls.gov/news.release',
    });
    expect(tokens[tokens.length - 1]).toEqual({ kind: 'text', value: '.' });
  });

  it('rejects unsafe javascript and data link schemes', () => {
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    const tokens = tokenizeInlineMarkdown('Bad [click](javascript:alert(1)) **bold** `code` *em*');
    expect(tokens.some((t) => t.kind === 'link')).toBe(false);
    expect(tokens).toContainEqual({ kind: 'bold', value: 'bold' });
    expect(tokens).toContainEqual({ kind: 'code', value: 'code' });
    expect(tokens).toContainEqual({ kind: 'italic', value: 'em' });
  });
});
