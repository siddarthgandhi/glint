import { describe, expect, it, vi } from 'vitest';
import { parseIrcFrame, parseIrcLine } from '@/page/chat/irc';
import { describeModAction, formatDuration, modActionFrom } from '@/page/chat/mod-actions';
import { createDuplicateFilter } from '@/page/chat/send-guard';
import { gqlChatMessage, installTransportHooks, setSendFilter } from '@/page/chat/transport';

// Lines in the shape Twitch sends them.
const TIMEOUT =
  '@ban-duration=600;room-id=92038375;target-user-id=123;tmi-sent-ts=1 :tmi.twitch.tv CLEARCHAT #caedrel :someguy';
const BAN = '@room-id=92038375;target-user-id=123 :tmi.twitch.tv CLEARCHAT #caedrel :someguy';
const CLEAR = '@room-id=92038375 :tmi.twitch.tv CLEARCHAT #caedrel';

describe('IRC parsing', () => {
  it('splits tags, prefix, command, params and trailing text', () => {
    const m = parseIrcLine('@badge-info=;display-name=A\\sB;emotes= :a!a@a.tmi.twitch.tv PRIVMSG #chan :hello :) there')!;
    expect(m.tags).toEqual({ 'badge-info': '', 'display-name': 'A B', emotes: '' });
    expect(m.prefix).toBe('a!a@a.tmi.twitch.tv');
    expect(m.command).toBe('PRIVMSG');
    expect(m.params).toEqual(['#chan']);
    expect(m.trailing).toBe('hello :) there');
  });

  it('handles lines without tags/prefix and multi-line frames', () => {
    expect(parseIrcLine('PING :tmi.twitch.tv')).toMatchObject({ command: 'PING', trailing: 'tmi.twitch.tv' });
    expect(parseIrcLine('')).toBeNull();
    expect(parseIrcFrame(`${TIMEOUT}\r\n${BAN}\r\n`).map((m) => m.command)).toEqual(['CLEARCHAT', 'CLEARCHAT']);
  });
});

describe('mod actions', () => {
  it('reads timeouts and bans from CLEARCHAT, ignoring full chat clears', () => {
    expect(modActionFrom(parseIrcLine(TIMEOUT)!)).toEqual({ login: 'someguy', duration: 600 });
    expect(modActionFrom(parseIrcLine(BAN)!)).toEqual({ login: 'someguy', duration: null });
    expect(modActionFrom(parseIrcLine(CLEAR)!)).toBeNull();
    expect(modActionFrom(parseIrcLine('PING :x')!)).toBeNull();
  });

  it('formats durations compactly', () => {
    expect(formatDuration(1)).toBe('1s');
    expect(formatDuration(600)).toBe('10m');
    expect(formatDuration(5400)).toBe('1h 30m');
    expect(formatDuration(3605)).toBe('1h');
    expect(formatDuration(1_209_600)).toBe('14d');
    expect(describeModAction({ login: 'x', duration: 60 })).toBe('was timed out for 1m');
    expect(describeModAction({ login: 'x', duration: null })).toBe('was permanently banned');
  });
});

describe('duplicate filter', () => {
  it('flags the same text within the window and says whether it was a retry', () => {
    let t = 0;
    const dup = createDuplicateFilter(1500, () => t);
    expect(dup({ text: 'hello', nonce: 'a' })).toBeNull();
    t = 40;
    expect(dup({ text: 'hello', nonce: 'a' })).toEqual({ afterMs: 40, sameNonce: true });
    expect(dup({ text: ' hello ', nonce: 'b' })).toEqual({ afterMs: 40, sameNonce: false });
    expect(dup({ text: 'something else' })).toBeNull();
    t = 2000; // a deliberate repeat later is fine
    expect(dup({ text: 'hello', nonce: 'c' })).toBeNull();
  });
});

describe('GQL send hook', () => {
  const body = (message: string, nonce: string) =>
    JSON.stringify({
      operationName: 'sendChatMessage',
      variables: { input: { channelID: '1', message, nonce, replyParentMessageID: null } },
      extensions: { persistedQuery: { version: 1, sha256Hash: 'x' } },
    });
  const GQL = 'https://gql.twitch.tv/gql';

  it('recognises sendChatMessage requests only', () => {
    expect(gqlChatMessage(GQL, { method: 'POST', body: body('hi', 'n1') })).toEqual({
      text: 'hi',
      channel: '1',
      nonce: 'n1',
      via: 'gql',
    });
    expect(gqlChatMessage(GQL, { body: JSON.stringify([{ operationName: 'Other' }]) })).toBeNull();
    expect(gqlChatMessage('https://example.com/gql', { body: body('hi', 'n1') })).toBeNull();
  });

  it("answers a duplicate with the first send's response, but lets a retry after a failure through", async () => {
    const real = vi.fn(async () => new Response('{"data":{"sendChatMessage":{"dropReason":null}}}'));
    window.fetch = real as typeof fetch;
    installTransportHooks();
    const dup = createDuplicateFilter();
    setSendFilter((m) => !!dup(m));

    const a = await window.fetch(GQL, { method: 'POST', body: body('double', 'n1') });
    const b = await window.fetch(GQL, { method: 'POST', body: body('double', 'n1') });
    expect(real).toHaveBeenCalledTimes(1);
    expect(await b.json()).toEqual(await a.json());

    real.mockImplementationOnce(async () => new Response('err', { status: 500 }));
    await window.fetch(GQL, { method: 'POST', body: body('flaky', 'n2') });
    await window.fetch(GQL, { method: 'POST', body: body('flaky', 'n2') });
    expect(real).toHaveBeenCalledTimes(3); // the retry really went out

    await window.fetch('https://example.com/other');
    expect(real).toHaveBeenCalledTimes(4); // unrelated requests untouched
    setSendFilter(null);
  });
});
