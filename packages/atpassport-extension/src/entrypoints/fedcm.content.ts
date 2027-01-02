import { showFedCmPrompt } from '@/lib/fedcm-prompt';
import type { AccountItem } from '@/lib/HandleManager';

declare global {
  function exportFunction(
    func: unknown,
    targetScope: unknown,
    options?: { defineAs?: string; allowCrossOriginArguments?: boolean }
  ): unknown;
  function cloneInto<T>(
    obj: T,
    targetScope: unknown,
    options?: { cloneFunctions?: boolean; wrapReflectors?: boolean }
  ): T;
}

interface FedCmResponse {
  token: string;
  type: string;
}

const INLINE_POLYFILL_CODE = `
(function() {
  if (typeof window === 'undefined') return;
  console.log('[atpassport] Main world FedCM polyfill loading on ' + window.location.href);

  // 1. IdentityCredential class
  if (!('IdentityCredential' in window)) {
    window.IdentityCredential = class IdentityCredential {};
    console.log('[atpassport] IdentityCredential class defined');
  }

  // 2. Feature / Permissions Policy patch
  try {
    if (window.FeaturePolicy && window.FeaturePolicy.prototype) {
      var origFP = window.FeaturePolicy.prototype.allowsFeature;
      window.FeaturePolicy.prototype.allowsFeature = function(feature) {
        if (feature === 'identity-credentials-get') return true;
        return origFP ? origFP.call(this, feature) : false;
      };
    }
    if (window.PermissionsPolicy && window.PermissionsPolicy.prototype) {
      var origPP = window.PermissionsPolicy.prototype.allowsFeature;
      window.PermissionsPolicy.prototype.allowsFeature = function(feature) {
        if (feature === 'identity-credentials-get') return true;
        return origPP ? origPP.call(this, feature) : false;
      };
    }
    var doc = document;
    var policy = doc.permissionsPolicy || doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      var origAllows = policy.allowsFeature.bind(policy);
      policy.allowsFeature = function(feature) {
        if (feature === 'identity-credentials-get') return true;
        return origAllows(feature);
      };
    }
  } catch (e) {}

  // 3. navigator.credentials.get patch
  if (typeof navigator !== 'undefined') {
    if (!navigator.credentials) {
      navigator.credentials = {};
    }
    var nav = navigator;
    var origGet = nav.credentials.get ? nav.credentials.get.bind(nav.credentials) : null;

    var customGet = function(options) {
      console.log('[atpassport] navigator.credentials.get called with:', options);
      var identity = options && options.identity;
      var providers = identity && identity.providers;
      function isAtPassportConfigUrl(configURL) {
        if (!configURL || typeof configURL !== 'string') return false;
        try {
          var url = new URL(configURL, window.location.href);
          var hostname = url.hostname.toLowerCase();
          var isLoopback =
            hostname === 'localhost' ||
            hostname === '127.0.0.1' ||
            hostname === '0.0.0.0' ||
            hostname === '[::1]';

          if (isLoopback) {
            if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
          } else {
            if (url.protocol !== 'https:') return false;
            var isAtPassportDomain =
              hostname === 'atpassport.net' ||
              hostname.endsWith('.atpassport.net');
            if (!isAtPassportDomain) return false;
          }

          return url.pathname === '/fedcm/config.json';
        } catch (e) {
          return false;
        }
      }

      var isAtPassport = providers && providers.some(function(p) {
        return p && isAtPassportConfigUrl(p.configURL);
      });

      if (!isAtPassport) {
        console.log('[atpassport] Not an AtPassport FedCM request, delegating to original');
        if (origGet) {
          return origGet(options);
        }
        return Promise.reject(new DOMException('The operation is not supported.', 'NotSupportedError'));
      }

      var requestId = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
      console.log('[atpassport] Dispatching atpassport-fedcm-request, requestId:', requestId);
      return new Promise(function(resolve, reject) {
        var timeoutId = setTimeout(function() {
          cleanup();
          console.warn('[atpassport] Request timed out for requestId:', requestId);
          reject(new DOMException('Request timed out.', 'AbortError'));
        }, 60000);

        function cleanup() {
          clearTimeout(timeoutId);
          window.removeEventListener('atpassport-fedcm-response', onResponse);
        }

        function onResponse(event) {
          try {
            var raw = event.detail;
            var data = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (!data || data.requestId !== requestId) return;
            cleanup();
            if (data.error) {
              reject(new DOMException(data.error.message || 'Error', data.error.name || 'AbortError'));
            } else {
              resolve({
                token: data.token,
                type: 'identity'
              });
            }
          } catch (e) {
            cleanup();
            reject(e);
          }
        }

        window.addEventListener('atpassport-fedcm-response', onResponse);

        var payload = JSON.stringify({ requestId: requestId, options: options });
        window.dispatchEvent(new CustomEvent('atpassport-fedcm-request', { detail: payload }));
      });
    };
    nav.credentials.get = customGet;
    if (window.CredentialsContainer && window.CredentialsContainer.prototype) {
      window.CredentialsContainer.prototype.get = customGet;
    }
    console.log('[atpassport] navigator.credentials.get patched successfully');
  }
})();
`;

export default defineContentScript({
  include: ['firefox'],
  matches: ['<all_urls>'],
  runAt: 'document_start',
  main() {
    console.log('[atpassport] FedCM content script main() initialized on:', window.location.href);
    // Shared flow to fetch accounts via background and display the FedCM prompt
    const executeFedCmFlow = async (): Promise<FedCmResponse> => {
      console.log('[atpassport] executeFedCmFlow requested');
      const rpOrigin = window.location.origin;

      // 1. Verify that the relying party is registered
      try {
        const rpCheck = await browser.runtime.sendMessage({
          type: 'VALIDATE_RP',
          origin: rpOrigin,
        });
        if (!rpCheck?.valid) {
          console.warn('[atpassport] RP origin is not registered:', rpOrigin);
          throw new DOMException(
            'The relying party is not registered with AtPassport.',
            'IdentityCredentialError'
          );
        }
      } catch (err) {
        if (err instanceof DOMException) throw err;
        console.warn('[atpassport] Error validating RP origin:', err);
        throw new DOMException(
          'Failed to validate relying party.',
          'IdentityCredentialError'
        );
      }

      // 2. Fetch accounts
      let accounts: AccountItem[] = [];
      try {
        const response = await browser.runtime.sendMessage({ type: 'FETCH_ACCOUNTS' });
        if (response?.success && Array.isArray(response.accounts)) {
          accounts = response.accounts;
        }
      } catch (err) {
        console.warn('[atpassport] Error fetching accounts from background:', err);
      }

      console.debug('[atpassport] Accounts retrieved for FedCM:', accounts?.length ?? 0);

      if (!accounts || accounts.length === 0) {
        // Return a generic error to prevent leaking whether the user is logged in
        throw new DOMException(
          'The user did not select an account or authentication could not be completed.',
          'IdentityCredentialError'
        );
      }

      const iconUrl = browser.runtime.getURL('/icons/icon48.png');

      return new Promise<FedCmResponse>((resolve, reject) => {
        showFedCmPrompt({
          accounts,
          iconUrl,
          rpDomain: window.location.hostname,
          onSelect: (selectedAccount) => {
            const cleanHandle = selectedAccount.handle.replace(/^@/, '');
            const did =
              selectedAccount.did ||
              `did:plc:${cleanHandle.replace(/[^a-zA-Z0-9]/g, '')}`;
            const token = JSON.stringify({
              v: 1,
              did,
              username: cleanHandle,
            });

            resolve({
              token,
              type: 'identity',
            });
          },
          onDismiss: () => {
            reject(new DOMException('User dismissed the credential manager.', 'AbortError'));
          },
        });
      });
    };

    // 1. Inject synchronous inline script into Main World
    try {
      const inlineScript = document.createElement('script');
      inlineScript.textContent = INLINE_POLYFILL_CODE;
      (document.head || document.documentElement).appendChild(inlineScript);
      inlineScript.remove();
    } catch (e) {
      console.debug('[atpassport] Inline script injection skipped/failed:', e);
    }

    // 2. Also inject the external polyfill script tag as fallback
    try {
      const script = document.createElement('script');
      script.src = browser.runtime.getURL('/injected.js');
      script.async = false;
      (document.head || document.documentElement).appendChild(script);
      script.onload = () => script.remove();
    } catch (e) {
      console.debug('[atpassport] Script tag injection fallback skipped/failed:', e);
    }

    // 3. Listen for CustomEvent FedCM requests (bridge for injected scripts or web pages)
    const processedRequests = new Set<string>();

    const handleCustomEvent = async (event: Event) => {
      const customEvent = event as CustomEvent<string | { requestId: string; options?: unknown }>;
      let data: { requestId: string; options?: unknown } | null = null;
      try {
        const raw = customEvent.detail;
        data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return;
      }

      const requestId = data?.requestId;
      if (!requestId || processedRequests.has(requestId)) return;
      processedRequests.add(requestId);
      console.log('[atpassport] Content script received atpassport-fedcm-request, requestId:', requestId);

      const respond = (detail: { requestId: string; token?: string; error?: { name: string; message: string } }) => {
        const payload = JSON.stringify(detail);
        window.dispatchEvent(
          new CustomEvent('atpassport-fedcm-response', {
            detail: payload,
          })
        );
      };

      try {
        const result = await executeFedCmFlow();
        respond({
          requestId,
          token: result.token,
        });
      } catch (err) {
        const errName = (err && typeof err === 'object' && 'name' in err) ? String(err.name) : 'IdentityCredentialError';
        const errMsg = (err && typeof err === 'object' && 'message' in err) ? String(err.message) : 'Failed to retrieve accounts.';
        respond({
          requestId,
          error: {
            name: errName,
            message: errMsg,
          },
        });
      }
    };

    window.addEventListener('atpassport-fedcm-request', handleCustomEvent);
  },
});
