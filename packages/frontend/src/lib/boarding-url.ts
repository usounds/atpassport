const reserved = ['username', 'handle', 'did', 'pdsurl', 'atpstate', 'error', 'iss', 'login_hint', 'boarding_token'];

export function hasReservedBoardingParam(url: URL): boolean {
  return reserved.some(key => url.searchParams.has(key));
}

export function stripHttpsPrefix(value: string): string {
  return value.replace(/^https:\/\//i, '');
}

export function toHttpsUrl(value: string): `https://${string}` | '' {
  const trimmed = stripHttpsPrefix(value.trim());
  return trimmed ? `https://${trimmed}` : '';
}

export function isValidBoardingInput(value: string, domain: string, method: string): boolean {
  const input = value.trim();
  if (!input || /^[a-z][a-z0-9+.-]*:\/\//i.test(input)) return false;
  const fullUrl = toHttpsUrl(input);
  try {
    const url = new URL(fullUrl);
    const hostname = url.hostname.toLowerCase();
    const lowerDomain = domain.toLowerCase();
    return fullUrl.length <= 2048 && url.protocol === 'https:' &&
      !hasReservedBoardingParam(url) && !url.username && !url.password && !fullUrl.includes('#') &&
      (hostname === lowerDomain || (method === 'oauth' && hostname.endsWith(`.${lowerDomain}`)));
  } catch {
    return false;
  }
}
