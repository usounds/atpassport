let migrationPromise: Promise<boolean> | null = null;

async function checkSession(path: 'status' | 'migrate'): Promise<boolean> {
  const response = await fetch(`/api/fedcm/${path}`, {
    method: path === 'status' ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const result = await response.json() as { ready?: boolean };
  if (!response.ok || typeof result.ready !== 'boolean') {
    throw new Error('Invalid FedCM session response');
  }
  return result.ready;
}

async function syncSession(): Promise<boolean> {
  if (!await checkSession('status')) {
    if (!await checkSession('migrate')) return false;
    // A successful POST does not guarantee the browser accepted the cookie.
    if (!await checkSession('status')) return false;
  }
  if (typeof navigator !== 'undefined') {
    try {
      await (navigator as Navigator & {
        login?: { setStatus: (status: 'logged-in') => Promise<void> };
      }).login?.setStatus('logged-in');
    } catch {
      // Login Status API is optional.
    }
  }
  return true;
}

export function ensureFedCmSession(): Promise<boolean> {
  migrationPromise ??= syncSession().catch(() => {
    migrationPromise = null;
    return false;
  });
  return migrationPromise;
}
