export class ProviderError extends Error {
  constructor(message, { provider = '', kind = 'server', retryAfter = null } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.provider = provider;
    this.kind = kind;
    this.retryAfter = retryAfter;
  }
}

const BLOCKED_RE = /safety|blocked|block_reason|content[_ ]policy|moderation|prohibited/i;

export function classifyHttp(provider, status, bodyText = '', headers) {
  const text = String(bodyText || '');
  let kind = 'server';
  // 402: a spent balance (Pollinations), directly or as the upstream status the worker passes on
  if (status === 429 || status === 402 || (status >= 500 && /"status"\s*:\s*402\b/.test(text))) kind = 'quota';
  else if (status === 401 || status === 403) kind = 'auth';
  else if (status === 413) kind = 'toolarge';
  else if (status === 400) kind = BLOCKED_RE.test(text) ? 'blocked' : 'badrequest';
  else if (status >= 500) kind = 'server';
  let retryAfter = null;
  const h = headers && typeof headers.get === 'function' ? headers.get('retry-after') : null;
  if (h != null && h !== '') {
    const n = Number(h);
    if (Number.isFinite(n) && n >= 0) retryAfter = n;
  }
  return new ProviderError(`${provider}: HTTP ${status} ${text.slice(0, 200)}`.trim(), { provider, kind, retryAfter });
}
