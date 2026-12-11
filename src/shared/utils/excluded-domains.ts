/** Canonicalize a hostname. This setting takes hosts rather than URLs or patterns. */
export function normalizeHostname(input: string): string | null {
  const candidate = input.trim().toLowerCase().replace(/\.$/, '');
  if (!candidate || /[\s/:?#@%*\\]/u.test(candidate)) return null;

  try {
    const { hostname } = new URL(`https://${candidate}`);
    const labels = hostname.split('.');
    if (hostname.length > 253 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
      return null;
    }
    return hostname;
  } catch {
    return null;
  }
}

/** Tolerate older profiles and ignore malformed imported entries. */
export function normalizeExcludedDomains(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  const domains = new Set<string>();
  for (const item of value) {
    const hostname = typeof item === 'string' ? normalizeHostname(item) : null;
    if (hostname) domains.add(hostname);
  }
  return [...domains];
}

export function isExcludedDomain(hostname: string, domains: readonly string[]): boolean {
  const host = normalizeHostname(hostname);
  return host !== null && domains.some(domain => host === domain || host.endsWith(`.${domain}`));
}
