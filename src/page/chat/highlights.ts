// Keyword highlights and the recent-chatters list. (The sound: ../sound.ts.)

import { ME_KEYWORD, type Settings } from '@/shared/settings';
import { getSettings } from '../config';
import { getCurrentUser } from '../twitch';

// ------------------------------------------------------------ keywords

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Builds one case-insensitive regex that matches any keyword as a whole word
 * (an optional leading @ is allowed). `{me}` expands to the user's login and
 * display name; it matches nothing while logged out.
 */
export function buildKeywordRegex(
  keywords: string[],
  user: { login: string; displayName: string } | null,
): RegExp | null {
  const words = new Set<string>();
  for (const raw of keywords) {
    const k = raw.trim();
    if (!k) continue;
    if (k !== ME_KEYWORD) words.add(k);
    else if (user) words.add(user.login).add(user.displayName);
  }
  if (!words.size) return null;
  const alternatives = [...words].map(escape).join('|');
  // \p{L}\p{N}_ = "word" characters in any language, so "sid" doesn't match "considered".
  return new RegExp(`(?:^|[^\\p{L}\\p{N}_])@?(?:${alternatives})(?=$|[^\\p{L}\\p{N}_])`, 'iu');
}

let cacheKey = '';
let cachedRe: RegExp | null = null;

/** Cached keyword regex for the current settings and user. */
function keywordRegex(s: Settings): RegExp | null {
  const user = getCurrentUser();
  const key = JSON.stringify([s.highlights.keywords, user?.login]);
  if (key !== cacheKey) {
    cacheKey = key;
    cachedRe = buildKeywordRegex(s.highlights.keywords, user);
  }
  return cachedRe;
}

let blockedKey = '';
let blockedRe: RegExp | null = null;

/** Whether `text` contains a blocked word (same matching as highlights). */
export function matchesBlocked(text: string): boolean {
  const s = getSettings().blocked;
  if (!s.enabled) return false;
  const key = JSON.stringify(s.keywords);
  if (key !== blockedKey) {
    blockedKey = key;
    blockedRe = buildKeywordRegex(s.keywords, null);
  }
  return !!blockedRe && blockedRe.test(text);
}

export function matchesKeyword(text: string): boolean {
  const s = getSettings();
  if (!s.highlights.enabled) return false;
  const re = keywordRegex(s);
  return !!re && re.test(text);
}

// ------------------------------------------------------------ chatters

const chatters = new Map<string, string>(); // login -> display name, most recent last

export function noteChatter(login: string, displayName: string) {
  if (!login) return;
  chatters.delete(login);
  chatters.set(login, displayName || login);
  if (chatters.size > 500) chatters.delete(chatters.keys().next().value!);
}

/** Display names, most recent chatter first. */
export function recentChatters(): string[] {
  return [...chatters.values()].reverse();
}

/** Display name of a recent chatter (falls back to the login). */
export function displayNameOf(login: string): string {
  return chatters.get(login) ?? login;
}

export function clearChatters() {
  chatters.clear();
}
