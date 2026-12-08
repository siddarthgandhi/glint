import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HistoryOp, HistoryPage, HistoryRecord } from '@/shared/history';
import type { ViewerCardInfo } from '@/page/twitch';

// Stand-ins for Twitch's React props and the saved-history round trip.
const cardInfo = vi.hoisted(() => ({ current: null as ViewerCardInfo | null }));
const stored = vi.hoisted(() => ({ page: { records: [], total: 0 } as HistoryPage }));
const live = vi.hoisted(() => new Set<(op: HistoryOp) => void>());

vi.mock('@/page/twitch', async (orig) => ({
  ...(await orig<typeof import('@/page/twitch')>()),
  getViewerCardInfo: () => cardInfo.current,
}));
vi.mock('@/page/chat/history', () => ({
  queryUserHistory: async () => stored.page,
  onHistoryOp: (fn: (op: HistoryOp) => void) => {
    live.add(fn);
    return () => live.delete(fn);
  },
}));

const { startUserHistory } = await import('@/page/ui/user-history');

const rec = (id: string, text: string, extra: Partial<HistoryRecord> = {}): HistoryRecord => ({
  id,
  channelId: '1',
  userId: '42',
  login: 'bob',
  displayName: 'Bob',
  ts: Date.now() - 60_000,
  kind: 'msg',
  text,
  ...extra,
});

/** Opens a fake user card and lets the panel load. */
async function openCard(info: ViewerCardInfo) {
  cardInfo.current = info;
  document.body.innerHTML = '<div class="viewer-card-layer"><div data-a-target="viewer-card"></div></div>';
  await vi.advanceTimersByTimeAsync(1100); // finds the layer, then syncs
  return document.querySelector('[data-a-target="viewer-card"]')!;
}

describe('user card history panel', () => {
  vi.useFakeTimers();
  startUserHistory();
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('shows saved messages, timeouts and deletions', async () => {
    stored.page = {
      records: [
        rec('a', 'first message'),
        rec('b', 'rude message', { deleted: true }),
        rec('c', '', { kind: 'timeout', duration: 600, text: undefined }),
      ],
      total: 3,
    };
    const card = await openCard({ targetLogin: 'bob', channelId: '1', isMod: false });
    const panel = card.querySelector('.glint-history')!;
    expect(panel).not.toBeNull();
    expect(panel.querySelector('.glint-hist-count')!.textContent).toBe('3 saved here');
    const rows = [...panel.querySelectorAll('.glint-hist-row')];
    expect(rows.map((r) => r.querySelector('.glint-hist-text')!.textContent!.trim())).toEqual([
      'first message',
      'rude message',
      'Was timed out for 10m',
    ]);
    expect(rows[1]!.classList.contains('glint-hist-row--deleted')).toBe(true);
    expect(panel.querySelector('.glint-hist-day')!.textContent).toBe('Today');
  });

  it('adds new messages from that person while the card is open', async () => {
    stored.page = { records: [rec('a', 'hello')], total: 1 };
    const card = await openCard({ targetLogin: 'bob', channelId: '1', isMod: false });
    live.forEach((fn) => fn({ op: 'add', record: rec('d', 'live one', { ts: Date.now() }) }));
    live.forEach((fn) => fn({ op: 'add', record: rec('e', 'someone else', { login: 'amy' }) }));
    live.forEach((fn) => fn({ op: 'delete', id: 'a' }));
    const texts = [...card.querySelectorAll('.glint-hist-row')].map((r) => r.textContent);
    expect(texts.some((t) => t?.includes('live one'))).toBe(true);
    expect(texts.some((t) => t?.includes('someone else'))).toBe(false);
    expect(card.querySelector('[data-id="a"]')!.classList.contains('glint-hist-row--deleted')).toBe(true);
  });

  it('explains an empty history', async () => {
    stored.page = { records: [], total: 0 };
    const card = await openCard({ targetLogin: 'bob', channelId: '1', isMod: false });
    expect(card.querySelector('.glint-hist-empty')!.textContent).toContain('Nothing saved');
  });

  it("stays out of the way in channels you moderate", async () => {
    stored.page = { records: [rec('a', 'hello')], total: 1 };
    const card = await openCard({ targetLogin: 'bob', channelId: '1', isMod: true });
    expect(card.querySelector('.glint-history')).toBeNull();
  });
});
