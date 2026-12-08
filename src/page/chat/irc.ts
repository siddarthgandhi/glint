// Parsing for Twitch's IRC chat protocol (IRCv3 with tags). Pure, for unit tests.
// Example line:
//   @ban-duration=600;room-id=1;target-user-id=2 :tmi.twitch.tv CLEARCHAT #chan :someone

export interface IrcMessage {
  tags: Record<string, string>;
  prefix: string;
  command: string;
  /** Middle params, e.g. ["#chan"]. */
  params: string[];
  /** Text after " :", e.g. the chat message or target login. */
  trailing: string;
}

const TAG_ESCAPES: Record<string, string> = { ':': ';', s: ' ', '\\': '\\', r: '\r', n: '\n' };

function unescapeTag(v: string): string {
  return v.replace(/\\(.?)/g, (_, c: string) => TAG_ESCAPES[c] ?? c);
}

/** Parses one IRC line; null if it isn't one. */
export function parseIrcLine(line: string): IrcMessage | null {
  let rest = line.replace(/\r?\n$/, '');
  if (!rest) return null;
  const tags: Record<string, string> = {};
  if (rest.startsWith('@')) {
    const sp = rest.indexOf(' ');
    if (sp < 0) return null;
    for (const pair of rest.slice(1, sp).split(';')) {
      const eq = pair.indexOf('=');
      if (eq < 0) tags[pair] = '';
      else tags[pair.slice(0, eq)] = unescapeTag(pair.slice(eq + 1));
    }
    rest = rest.slice(sp + 1);
  }
  let prefix = '';
  if (rest.startsWith(':')) {
    const sp = rest.indexOf(' ');
    if (sp < 0) return null;
    prefix = rest.slice(1, sp);
    rest = rest.slice(sp + 1);
  }
  let trailing = '';
  const t = rest.indexOf(' :');
  if (t >= 0) {
    trailing = rest.slice(t + 2);
    rest = rest.slice(0, t);
  } else if (rest.startsWith(':')) {
    trailing = rest.slice(1);
    rest = '';
  }
  const [command = '', ...params] = rest.split(' ').filter(Boolean);
  if (!command) return null;
  return { tags, prefix, command, params, trailing };
}

/** A WebSocket frame can carry several lines. */
export function parseIrcFrame(data: string): IrcMessage[] {
  return data
    .split('\r\n')
    .map(parseIrcLine)
    .filter((m): m is IrcMessage => !!m);
}
