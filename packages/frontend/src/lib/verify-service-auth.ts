import { getAtprotoVerificationMaterial } from '@atcute/identity';
import { getPublicKeyFromDidController, verifySig } from '@atcute/crypto';
import { encodeUtf8 } from '@atcute/uint8array';
import { resolveDidDocument } from './atproto-server';
import type { AtprotoDid } from '@atcute/lexicons/syntax';

const MAX_TOKEN_TTL_SECONDS = 5 * 60;
const CLOCK_SKEW_SECONDS = 60;
const BASE64URL_SEGMENT_PATTERN = /^[A-Za-z0-9_-]+$/;
const SUPPORTED_ATPROTO_ALGS = new Set(['ES256K', 'ES256']);

function decodeBase64UrlBytes(segment: string): Uint8Array<ArrayBuffer> | null {
  if (!BASE64URL_SEGMENT_PATTERN.test(segment)) {
    return null;
  }
  const buf = Buffer.from(segment, 'base64url');
  if (buf.byteLength === 0) {
    return null;
  }
  const copy = new Uint8Array(new ArrayBuffer(buf.byteLength));
  copy.set(buf);
  return copy;
}

function parseBase64UrlJson(segment: string): Record<string, unknown> | null {
  const bytes = decodeBase64UrlBytes(segment);
  if (!bytes) {
    return null;
  }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  return parsed as Record<string, unknown>;
}

/**
 * Parses and verifies the Service Auth JWT (Proxy JWT) from an atproto request.
 *
 * ATProto Service Auth uses ES256K (secp256k1) / ES256 with low-S non-malleability
 * (`allowMalleableSig: false`), which `jose`'s `jwtVerify` does not support.
 * The header and payload are strictly parsed solely to resolve the issuer's DID
 * and validate claims before cryptographic verification via `@atcute/crypto`'s `verifySig`.
 *
 * Returns the originating user's DID (iss) if valid, or null otherwise.
 */
export async function verifyServiceAuth(request: Request, expectedLxm?: string): Promise<AtprotoDid | null> {
  try {
    const authHeader = request.headers.get('authorization');

    // The request sent through the PDS proxy has an 'Authorization: Bearer <JWT>' header
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.warn('[verifyServiceAuth] Missing or invalid Authorization header');
      return null;
    }

    const token = authHeader.replace('Bearer ', '').trim();

    // Step 1: Strictly parse the JWT parts and reject unsupported algorithms upfront
    const parts = token.split('.');
    if (parts.length !== 3) {
      console.warn('[verifyServiceAuth] Invalid JWT format');
      return null;
    }

    const [headerB64, payloadB64, signatureB64] = parts;
    const message = encodeUtf8(`${headerB64}.${payloadB64}`);
    const signature = decodeBase64UrlBytes(signatureB64);
    const header = parseBase64UrlJson(headerB64);
    const payload = parseBase64UrlJson(payloadB64);

    if (!signature || !header || !payload) {
      console.warn('[verifyServiceAuth] Malformed JWT segment');
      return null;
    }

    if (typeof header.alg !== 'string' || !SUPPORTED_ATPROTO_ALGS.has(header.alg)) {
      console.warn('[verifyServiceAuth] Unsupported JWT algorithm:', header.alg);
      return null;
    }

    const iss = payload.iss; // Issuer: Typically the user's DID directly in Service Auth JWT.
    const aud = payload.aud; // Audience: The destination DID (did:web:yourhost)
    const lxm = payload.lxm;


    if (!iss || typeof iss !== 'string' || !iss.startsWith('did:')) {
      console.warn('[verifyServiceAuth] Invalid issuer in JWT payload:', iss);
      return null;
    }

    // Step 2: Validate audience (Audience is usually our did:web:host)
    const host = request.headers.get('host') || 'atpassport.net';
    const expectedAud = `did:web:${host}`;
    
    if (aud !== expectedAud) {
      const allowedAuds = [expectedAud, `did:web:atpassport.net`, `did:web:dev.atpassport.net`];
      if (!allowedAuds.includes(aud as string)) {
        console.warn('[verifyServiceAuth] Audience mismatch. Expected one of: %s, Got: %s', allowedAuds.join(', '), aud);
        return null;
      }
    }

    if (expectedLxm && lxm !== expectedLxm) {
      console.warn('[verifyServiceAuth] Method mismatch. Expected: %s, Got: %s', expectedLxm, lxm);
      return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      console.warn('[verifyServiceAuth] Missing or invalid expiration');
      return null;
    }

    if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat)) {
      console.warn('[verifyServiceAuth] Missing or invalid issued-at time');
      return null;
    }

    if (payload.exp <= now - CLOCK_SKEW_SECONDS) {
      console.warn('[verifyServiceAuth] Token expired');
      return null;
    }

    if (payload.iat > now + CLOCK_SKEW_SECONDS) {
      console.warn('[verifyServiceAuth] Token issued in the future');
      return null;
    }

    if (payload.exp - payload.iat > MAX_TOKEN_TTL_SECONDS + CLOCK_SKEW_SECONDS) {
      console.warn('[verifyServiceAuth] Token TTL is too long');
      return null;
    }

    if (payload.nbf !== undefined) {
      if (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf)) {
        console.warn('[verifyServiceAuth] Invalid not-before time');
        return null;
      }
      if (payload.nbf > now + CLOCK_SKEW_SECONDS) {
        console.warn('[verifyServiceAuth] Token is not active yet');
        return null;
      }
    }

    // Step 3: Resolve the DID document and get verification material
    const didDoc = await resolveDidDocument(iss);
    if (!didDoc) {
      console.warn('[verifyServiceAuth] Could not resolve DID document for iss:', iss);
      return null;
    }

    const material = getAtprotoVerificationMaterial(didDoc);
    if (!material) {
      console.warn('[verifyServiceAuth] No atproto verification material found in DID document for iss:', iss);
      return null;
    }

    // Step 4: Verify the signature
    const publicKey = getPublicKeyFromDidController(material);
    
    if (publicKey.jwtAlg !== header.alg) {
      console.warn('[verifyServiceAuth] Algorithm mismatch. Expected: %s, Got: %s', publicKey.jwtAlg, header.alg);
      return null;
    }

    const isValid = await verifySig(publicKey, signature, message, { allowMalleableSig: false });
    if (!isValid) {
       console.warn('[verifyServiceAuth] Invalid JWT signature');
       return null;
    }

    return iss as AtprotoDid;
  } catch (error) {
    console.error('[verifyServiceAuth] Failed to parse Service Auth JWT:', error);
    return null;
  }
}
