/**
 * Compile-time contract tests. Checked by `tsc -p tsconfig.test.json`
 * (part of `pnpm test`); an unused @ts-expect-error fails the build.
 */
import { expectTypeOf } from 'vitest';
import {
  AtPassport,
  type AtPassportCallbackResult,
  type AtPassportErrorCode,
  type AtPassportLang,
  AtPassportUI,
} from '../index';

const callbackUrl = 'https://app.example/cb';

// --- without requiredParams: customParams is optional ---
const plain = new AtPassport({ callbackUrl });
expectTypeOf(plain).toEqualTypeOf<AtPassport<never>>();
plain.generateAuthUrl();
plain.generateAuthUrl({ any: 'value' });
plain.generateAddUrl('alice.example');
// @ts-expect-error reserved callback parameter
plain.generateAuthUrl({ handle: 'x' });
// @ts-expect-error reserved callback parameter
plain.generateAddUrl('alice.example', { atpstate: 'x' });
// @ts-expect-error values must be strings
plain.generateAuthUrl({ n: 1 });

// --- with requiredParams: keys are inferred and enforced ---
const strict = new AtPassport({ callbackUrl, requiredParams: ['returnTo', 'tenant'] });
expectTypeOf(strict).toEqualTypeOf<AtPassport<'returnTo' | 'tenant'>>();
strict.generateAuthUrl({ returnTo: '/', tenant: 't' });
strict.generateAuthUrl({ returnTo: '/', tenant: 't', extra: 'ok' });
strict.generateAddUrl('alice.example', { returnTo: '/', tenant: 't' });
// @ts-expect-error customParams is required
strict.generateAuthUrl();
// @ts-expect-error tenant is missing
strict.generateAuthUrl({ returnTo: '/' });
// @ts-expect-error customParams is required
strict.generateAddUrl('alice.example');

// --- parseCallback ---
// @ts-expect-error expectedState is required
plain.parseCallback(callbackUrl);
// @ts-expect-error expectedState must be a string, not possibly undefined
plain.parseCallback(callbackUrl, undefined as string | undefined);
plain.parseCallback(new URL(callbackUrl), 's');
plain.parseCallback(new Request(callbackUrl), 's');
plain.parseCallback({ url: callbackUrl }, 's');
// @ts-expect-error URLSearchParams cannot be checked against callbackUrl
plain.parseCallback(new URLSearchParams('a=1'), 's');

const result = strict.parseCallback(callbackUrl, 's');
expectTypeOf(result).toEqualTypeOf<AtPassportCallbackResult<'returnTo' | 'tenant'>>();
expectTypeOf(result.username).toEqualTypeOf<string>();
expectTypeOf(result.did).toEqualTypeOf<string>();
expectTypeOf(result.pdsUrl).toEqualTypeOf<string>();
expectTypeOf(result.customParams.returnTo).toEqualTypeOf<string>();

// --- options ---
// @ts-expect-error unsupported language
new AtPassport({ callbackUrl, lang: 'it' });
// @ts-expect-error requiredParams is an array of names, not the old object form
new AtPassport({ callbackUrl, requiredParams: { returnTo: 'string' } });

// --- AtPassportUI covers every supported language ---
type TranslatedLang = Extract<keyof typeof AtPassportUI, AtPassportLang>;
expectTypeOf<TranslatedLang>().toEqualTypeOf<AtPassportLang>();

// --- error codes are a closed union ---
expectTypeOf<'state_mismatch'>().toExtend<AtPassportErrorCode>();
expectTypeOf<'access_denied'>().toExtend<AtPassportErrorCode>();
expectTypeOf<'method_not_allowed'>().toExtend<AtPassportErrorCode>();
expectTypeOf<'embedded_context'>().toExtend<AtPassportErrorCode>();
// @ts-expect-error "error" is a reserved callback parameter
plain.generateAuthUrl({ error: 'x' });
// @ts-expect-error "login_hint" is a reserved callback parameter
plain.generateAuthUrl({ login_hint: '1' });
// @ts-expect-error "login_hint" is a reserved callback parameter
void plain.start({ customParams: { login_hint: '1' } });
// @ts-expect-error "login_hint" is a reserved callback parameter
plain.startIfRequested({ customParams: { login_hint: '1' } });
// @ts-expect-error "login_hint" is a reserved callback parameter
plain.createStartRedirectIfRequested(new Request(callbackUrl), { login_hint: '1' });
// @ts-expect-error "boarding_token" is a reserved callback parameter
plain.generateAuthUrl({ boarding_token: 'token' });
// @ts-expect-error "boarding_token" is a reserved callback parameter
plain.startIfRequested({ customParams: { boarding_token: 'token' } });
// @ts-expect-error unknown error code
const unknownCode: AtPassportErrorCode = 'whatever';
void unknownCode;

// --- v1.1.0 high-level API ---
void plain.start();
void plain.start({ fallbackUrl: '/api/login' });
void plain.start({ customParams: { any: 'value' } });
void strict.start({ customParams: { returnTo: '/', tenant: 't' } });
void strict.start({ fallbackUrl: '/api/login' });
// @ts-expect-error strict client requires customParams or fallbackUrl
void strict.start();
// @ts-expect-error tenant is missing when no fallbackUrl is provided
void strict.start({ customParams: { returnTo: '/' } });

expectTypeOf(plain.startIfRequested()).toEqualTypeOf<boolean>();
expectTypeOf(plain.startIfRequested({ fallbackUrl: '/api/login' })).toEqualTypeOf<boolean>();
expectTypeOf(strict.startIfRequested({ customParams: { returnTo: '/', tenant: 't' } })).toEqualTypeOf<boolean>();
expectTypeOf(strict.startIfRequested({ fallbackUrl: '/api/login' })).toEqualTypeOf<boolean>();
// @ts-expect-error strict client requires customParams or fallbackUrl
strict.startIfRequested();

expectTypeOf(plain.createStartRedirectIfRequested(new Request(callbackUrl))).toEqualTypeOf<Response | null>();
expectTypeOf(strict.createStartRedirectIfRequested(new Request(callbackUrl), { returnTo: '/', tenant: 't' })).toEqualTypeOf<Response | null>();
// @ts-expect-error customParams is required
strict.createStartRedirectIfRequested(new Request(callbackUrl));

plain.createLoginRedirect();
plain.createLoginRedirect({ any: 'value' });
strict.createLoginRedirect({ returnTo: '/', tenant: 't' });
// @ts-expect-error customParams is required
strict.createLoginRedirect();

const resolved = strict.resolveCallback();
expectTypeOf(resolved).toEqualTypeOf<AtPassportCallbackResult<'returnTo' | 'tenant'>>();
const handled = strict.handleCallbackRequest(new Request(callbackUrl));
expectTypeOf(handled.result).toEqualTypeOf<AtPassportCallbackResult<'returnTo' | 'tenant'>>();
expectTypeOf(handled.setCookie).toEqualTypeOf<string>();

// --- trustCallbackOrigin & clearAtpstateCookie ---
new AtPassport({ callbackUrl, trustCallbackOrigin: true });
// @ts-expect-error trustCallbackOrigin must be boolean
new AtPassport({ callbackUrl, trustCallbackOrigin: 'yes' });
expectTypeOf(plain.clearAtpstateCookie()).toEqualTypeOf<string>();
expectTypeOf(plain.clearAtpstateCookie({ httpOnly: false })).toEqualTypeOf<string>();
