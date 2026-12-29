const reserved = ['username', 'handle', 'did', 'pdsurl', 'atpstate', 'error', 'iss', 'login_hint'];

export function hasReservedBoardingParam(url: URL): boolean {
  return reserved.some(key => url.searchParams.has(key));
}
