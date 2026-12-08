import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyHistoryOps,
  clearHistory,
  closeHistoryDb,
  historyStats,
  pruneHistory,
  queryHistory,
  retentionDays,
  sanitizeOps,
  sanitizeQuery,
  sanitizeRecord,
  type HistoryRecord,
} from '@/shared/history';
import { historyOpFrom } from '@/page/chat/history';
import { parseIrcLine } from '@/page/chat/irc';
import { daysApart, splitTwitchEmotes } from '@/page/ui/user-history';

const irc = (line: string) => parseIrcLine(line)!;

describe('reading history from IRC', () => {
  it('turns a chat message into a record', () => {
    const op = historyOpFrom(
      irc(
        '@display-name=Some_Guy;emotes=25:0-4;id=abc-123;room-id=1;tmi-sent-ts=1700000000000;user-id=42 :some_guy!some_guy@some_guy.tmi.twitch.tv PRIVMSG #chan :Kappa hello',
      ),
    );
    expect(op).toEqual({
      op: 'add',
      record: {
        id: 'abc-123',
        channelId: '1',
        userId: '42',
        login: 'some_guy',
        displayName: 'Some_Guy',
        ts: 1700000000000,
        kind: 'msg',
        text: 'Kappa hello',
        emotes: '25:0-4',
      },
    });
  });

  it('unwraps /me messages', () => {
    const op = historyOpFrom(
      irc('@id=m1;room-id=1;user-id=2;tmi-sent-ts=5 :a!a@a.tmi.twitch.tv PRIVMSG #c :\u0001ACTION waves\u0001'),
    );
    expect(op).toMatchObject({ record: { text: 'waves', action: true } });
  });

  it('records timeouts and bans, but not full chat clears', () => {
    const t = historyOpFrom(
      irc('@ban-duration=600;room-id=1;target-user-id=42;tmi-sent-ts=9 :tmi.twitch.tv CLEARCHAT #c :some_guy'),
    );
    expect(t).toMatchObject({ record: { id: '1:42:t:9', kind: 'timeout', duration: 600, login: 'some_guy' } });
    const b = historyOpFrom(irc('@room-id=1;target-user-id=42;tmi-sent-ts=9 :tmi.twitch.tv CLEARCHAT #c :some_guy'));
    expect(b).toMatchObject({ record: { id: '1:42:b:9', kind: 'ban' } });
    expect(b!.op === 'add' && 'duration' in b!.record).toBe(false);
    expect(historyOpFrom(irc('@room-id=1;tmi-sent-ts=9 :tmi.twitch.tv CLEARCHAT #c'))).toBeNull();
  });

  it('marks single deleted messages', () => {
    expect(historyOpFrom(irc('@login=a;target-msg-id=abc-123 :tmi.twitch.tv CLEARMSG #c :oops'))).toEqual({
      op: 'delete',
      id: 'abc-123',
    });
    expect(historyOpFrom(irc(':tmi.twitch.tv PING'))).toBeNull();
  });
});

describe('checking what the page sends', () => {
  const good = { id: 'x1', channelId: '1', userId: '2', login: 'Bob', ts: 10, kind: 'msg', text: 'hi' };

  it('accepts a good record and lowercases the login', () => {
    expect(sanitizeRecord(good)).toEqual({ ...good, login: 'bob', displayName: 'bob' });
  });

  it('rejects malformed or forged records', () => {
    expect(sanitizeRecord({ ...good, channelId: 'abc' })).toBeNull();
    expect(sanitizeRecord({ ...good, login: 'bad name' })).toBeNull();
    expect(sanitizeRecord({ ...good, id: '<img>' })).toBeNull();
    expect(sanitizeRecord({ ...good, ts: 'now' })).toBeNull();
    expect(sanitizeRecord({ ...good, kind: 'other' })).toBeNull();
    expect(sanitizeRecord({ ...good, text: '' })).toBeNull();
    expect(sanitizeRecord({ ...good, kind: 'timeout', text: undefined })).toBeNull(); // no duration
    expect(sanitizeRecord(null)).toBeNull();
  });

  it('drops unknown fields and trims long text', () => {
    const r = sanitizeRecord({ ...good, text: 'a'.repeat(5000), evil: 1, emotes: '1:0-1;bad' })!;
    expect(r.text).toHaveLength(1000);
    expect(r).not.toHaveProperty('evil');
    expect(r).not.toHaveProperty('emotes');
  });

  it('filters op lists and queries', () => {
    expect(sanitizeOps([{ op: 'add', record: good }, { op: 'delete', id: 'x1' }, { op: 'nope' }, 'x'])).toHaveLength(2);
    expect(sanitizeOps('nope')).toEqual([]);
    expect(sanitizeQuery({ channelId: '1', login: 'Bob', limit: 9999 })).toEqual({
      channelId: '1',
      login: 'bob',
      limit: 200,
      before: undefined,
    });
    expect(sanitizeQuery({ channelId: '1; drop', login: 'bob' })).toBeNull();
  });

  it('snaps retention to an offered choice', () => {
    expect(retentionDays(90)).toBe(90);
    expect(retentionDays(12)).toBe(30);
  });
});

describe('history store', () => {
  const msg = (id: string, ts: number, extra: Partial<HistoryRecord> = {}): HistoryRecord => ({
    id,
    channelId: '1',
    userId: '42',
    login: 'bob',
    displayName: 'Bob',
    ts,
    kind: 'msg',
    text: `message ${id}`,
    ...extra,
  });
  const add = (...records: HistoryRecord[]) => applyHistoryOps(records.map((record) => ({ op: 'add', record })));

  beforeEach(clearHistory);
  afterEach(closeHistoryDb);

  it("returns one person's history in a channel, oldest first, with a total", async () => {
    await add(msg('a', 1), msg('b', 2), msg('c', 3), msg('other-user', 4, { login: 'amy' }), msg('other-ch', 5, { channelId: '9' }));
    const page = await queryHistory({ channelId: '1', login: 'bob', limit: 50 });
    expect(page.records.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(page.total).toBe(3);
  });

  it('pages backwards from the newest', async () => {
    await add(...Array.from({ length: 7 }, (_, i) => msg(`m${i}`, i + 1)));
    const newest = await queryHistory({ channelId: '1', login: 'bob', limit: 3 });
    expect(newest.records.map((r) => r.id)).toEqual(['m4', 'm5', 'm6']);
    const older = await queryHistory({ channelId: '1', login: 'bob', limit: 3, before: newest.records[0]!.ts });
    expect(older.records.map((r) => r.id)).toEqual(['m1', 'm2', 'm3']);
  });

  it('marks deleted messages, and a second tab saving the same message keeps the mark', async () => {
    await add(msg('a', 1));
    await applyHistoryOps([{ op: 'delete', id: 'a' }, { op: 'delete', id: 'never-saved' }]);
    await add(msg('a', 1)); // same message from another tab
    const [r] = (await queryHistory({ channelId: '1', login: 'bob', limit: 5 })).records;
    expect(r!.deleted).toBe(true);
  });

  it('prunes by age and by the record cap', async () => {
    const day = 86_400_000;
    const now = 100 * day;
    await add(msg('old', now - 40 * day), msg('mid', now - 10 * day), msg('new1', now - day), msg('new2', now));
    expect(await pruneHistory(30, now)).toBe(1);
    expect(await pruneHistory(30, now, 2)).toBe(1); // over the cap: drop the oldest left
    const page = await queryHistory({ channelId: '1', login: 'bob', limit: 10 });
    expect(page.records.map((r) => r.id)).toEqual(['new1', 'new2']);
  });

  it('counts and clears everything', async () => {
    await add(msg('a', 5), msg('b', 7));
    expect(await historyStats()).toEqual({ count: 2, oldest: 5 });
    await clearHistory();
    expect(await historyStats()).toEqual({ count: 0, oldest: null });
  });
});

describe('drawing saved messages', () => {
  it('splits Twitch emotes by code point position', () => {
    expect(splitTwitchEmotes('Kappa hi Kappa', '25:0-4,9-13')).toEqual([
      { emoteId: '25', code: 'Kappa' },
      { text: ' hi ' },
      { emoteId: '25', code: 'Kappa' },
    ]);
    // The emoji is one code point but two UTF-16 units.
    expect(splitTwitchEmotes('😀 Kappa', '25:2-6')).toEqual([{ text: '😀 ' }, { emoteId: '25', code: 'Kappa' }]);
  });

  it('ignores bad or overlapping ranges', () => {
    expect(splitTwitchEmotes('hello', '1:0-99')).toEqual([{ text: 'hello' }]);
    expect(splitTwitchEmotes('abcdef', '1:0-3/2:2-4')).toEqual([{ emoteId: '1', code: 'abcd' }, { text: 'ef' }]);
    expect(splitTwitchEmotes('plain')).toEqual([{ text: 'plain' }]);
  });

  it('counts calendar days in local time', () => {
    const now = new Date(2026, 11, 8, 0, 30).getTime();
    expect(daysApart(new Date(2026, 11, 8, 0, 5).getTime(), now)).toBe(0);
    expect(daysApart(new Date(2026, 11, 7, 23, 50).getTime(), now)).toBe(1);
    expect(daysApart(new Date(2026, 10, 30, 12).getTime(), now)).toBe(8);
  });
});
