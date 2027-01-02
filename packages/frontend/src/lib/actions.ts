'use server';

import { revalidatePath } from 'next/cache';
import {
  getSessionUuid,
  createSessionToken,
  SESSION_COOKIE_NAME,
  refreshSession,
  setFedCmSessionCookie,
} from './session';
import {
  getAssociations,
  swapPositions,
  updateAssociation,
  deleteAssociation,
  addAssociation,
  touchSessionSafely,
  getSessionAssociationsAndSettings,
  updateExpressLoginSetting,
} from './models';
import type { ExpressDelay } from './callback-redirect';
import { resolveIdentity, resolveDidDocument } from './atproto-server';
import { getUuidByShareToken, deleteShareToken } from './share';
import { cookies, headers } from 'next/headers';
import { getClientIp, isRateLimited } from './rate-limit';
import { getVerifiedDomainFromDb, getVerifiedDomainsByDid, VerifiedDomain } from './security';
import { didSchema, handleSchema } from './schemas';
import { isActorIdentifier } from '@atcute/lexicons/syntax';

/**
 * Marks the session as used: extends the session cookie and the handles'
 * retention (365 days from the last use). Called when the handle list or the
 * sign-in screen is shown.
 */
export async function touchSessionAction() {
  const headerList = await headers();
  const ip = getClientIp(headerList);
  const limit = process.env.E2E_TEST === "true" ? 200 : 30;
  if (await isRateLimited(`action:touch:ip:${ip}`, limit, 60000)) return;

  const uuid = await getSessionUuid();
  if (!uuid) return;
  await refreshSession();
  await touchSessionSafely(uuid);
}

/**
 * DID からハンドル名を解決します。
 */
export async function resolveHandle(did: string) {
  const validation = didSchema.safeParse(did);
  if (!validation.success) {
    return { did: null, handle: null, pdsUrl: null };
  }

  const headerList = await headers();
  const host = headerList.get('host') || '';
  const isE2E = process.env.E2E_TEST === "true" || host.includes(':3001');

  if (isE2E && (did === "test.bsky.social" || did === "did:plc:mock")) {
    return {
      did: "did:plc:mock",
      handle: "test.bsky.social",
      pdsUrl: "https://bsky.social"
    };
  }

  try {
    const result = await resolveIdentity(did);
    return {
      did: result?.did || null,
      handle: result?.handle || null,
      pdsUrl: result?.pdsUrl || null
    };
  } catch (error) {
    console.error('[resolveHandle] Failed to resolve DID %s:', did, error);
    return { did: null, handle: null, pdsUrl: null };
  }
}

/**
 * OAuth のアカウント指定（handle/DID）から DID を解決します。
 */
export async function resolveActorDid(actorIdentifier: string) {
  if (!isActorIdentifier(actorIdentifier)) {
    return { did: null };
  }

  const headerList = await headers();
  const host = headerList.get('host') || '';
  const isE2E = process.env.E2E_TEST === "true" || host.includes(':3001');

  if (isE2E && (actorIdentifier === "test.bsky.social" || actorIdentifier === "did:plc:mock")) {
    return { did: "did:plc:mock" };
  }

  try {
    const result = await resolveIdentity(actorIdentifier);
    return { did: result?.did || null };
  } catch (error) {
    console.error('[resolveActorDid] Failed to resolve actor %s:', actorIdentifier, error);
    return { did: null };
  }
}

/**
 * DID ドキュメントを解決します。
 */
export async function resolveDidDoc(did: string) {
  const headerList = await headers();
  const host = headerList.get('host') || '';
  const isE2E = process.env.E2E_TEST === "true" || host.includes(':3001');

  if (isE2E && did === "did:plc:mock") {
    return {
      id: "did:plc:mock",
      service: [
        {
          id: "#atproto_pds",
          type: "AtprotoPersonalDataServer",
          serviceEndpoint: "https://bsky.social"
        }
      ],
      alsoKnownAs: ["at://test.bsky.social"]
    };
  }

  try {
    return await resolveDidDocument(did);
  } catch (error) {
    console.error('[resolveDidDoc] Failed to resolve DID document for %s:', did, error);
    return null;
  }
}


export async function registerHandle(handle: string): Promise<{ success: boolean; error?: string }> {
  try {
    const validation = handleSchema.safeParse(handle);
    if (!validation.success) {
      return { success: false, error: "Invalid handle format" };
    }

    // Rate limiting based on IP
    const headerList = await headers();
    const ip = getClientIp(headerList);
    const limit = process.env.E2E_TEST === "true" ? 100 : 15;
    if (await isRateLimited(`action:register:ip:${ip}`, limit, 60000)) {
      console.warn('[ServerAction:registerHandle] Rate limited for IP: %s', ip);
      return { success: false, error: "Too many requests. Please try again later." };
    }

    const uuid = await getSessionUuid();
    if (!uuid) return { success: false, error: "No session found" };

    const result = await resolveIdentity(handle);
    if (!result || !result.did || !result.pdsUrl || !result.handle) {
      return { success: false, error: "Handle not found or missing PDS" };
    }

    const { did, pdsUrl, handle: resolvedHandle } = result;
    const associations = await getAssociations(uuid);
    

    // DIDベースで既存の登録を確認
    const existing = associations.find(a => a.did === did);

    if (existing) {
      // 既にDIDが登録されている場合は、最新のハンドルとPDS URLで更新する
      await updateAssociation(uuid, did, {
        handle: resolvedHandle,
        pdsUrl: pdsUrl
      });
    } else {
      // 新規登録
      await addAssociation(uuid, did, resolvedHandle, pdsUrl);
      if (associations.length === 1) {
        const sessionData = await getSessionAssociationsAndSettings(uuid);
        if (sessionData?.expressLogin && !sessionData.expressTargetDid) {
          await updateExpressLoginSetting(uuid, true, {
            expressTargetDid: associations[0].did,
            expressDelay: sessionData.expressDelay,
          });
        }
      }
    }
    
    revalidatePath('/[locale]', 'page');
    revalidatePath('/[locale]/handles', 'page');
    revalidatePath('/[locale]/authentication', 'page');
    await refreshSession();
    return { success: true };
  } catch (error) {
    console.error('[ServerAction:registerHandle] ERROR:', error);
    return { success: false, error: "Internal server error" };
  }
}

export async function setPrimaryAssociation(did: string) {
  const uuid = await getSessionUuid();
  if (!uuid) return;

  const associations = await getAssociations(uuid);

  for (const assoc of associations) {
    if (assoc.did === did) {
      if (!assoc.isPrimary) {
        await updateAssociation(uuid, assoc.did, { isPrimary: true });
      }
    } else if (assoc.isPrimary) {
      await updateAssociation(uuid, assoc.did, { isPrimary: false });
    }
  }

  await refreshSession();
}

export async function refreshAssociation(did: string) {
  const headerList = await headers();
  const ip = getClientIp(headerList);
  const limit = process.env.E2E_TEST === "true" ? 100 : 15;
  if (await isRateLimited(`action:refresh:ip:${ip}`, limit, 60000)) {
    console.warn('[ServerAction:refreshAssociation] Rate limited for IP: %s', ip);
    return false;
  }

  const uuid = await getSessionUuid();
  if (!uuid) return false;

  const result = await resolveIdentity(did);
  if (result && result.handle && result.pdsUrl) {
    await updateAssociation(uuid, did, {
      handle: result.handle,
      pdsUrl: result.pdsUrl,
    });
    revalidatePath('/[locale]', 'page');
    revalidatePath('/[locale]/handles', 'page');
    revalidatePath('/[locale]/authentication', 'page');
    await refreshSession();
    return true;
  }
  return false;
}

export async function removeAssociation(did: string) {
  const validation = didSchema.safeParse(did);
  if (!validation.success) {
    console.error('[removeAssociation] Invalid DID format:', did);
    return false;
  }

  const uuid = await getSessionUuid();
  if (!uuid) return false;

  const sessionData = await getSessionAssociationsAndSettings(uuid);
  await deleteAssociation(uuid, did);
  if (sessionData) {
    const remainingCount = sessionData.associations.filter((a) => a.did !== did).length;
    if (sessionData.expressTargetDid === did || (sessionData.expressLogin && remainingCount === 0)) {
      await updateExpressLoginSetting(uuid, false, {
        expressTargetDid: null,
        expressDelay: sessionData.expressDelay,
      });
    }
  }
  revalidatePath('/[locale]', 'page');
  revalidatePath('/[locale]/handles', 'page');
  revalidatePath('/[locale]/authentication', 'page');
  await refreshSession();
  return true;
}

export async function moveAssociation(did: string, direction: 'up' | 'down') {
  const uuid = await getSessionUuid();
  if (!uuid) return false;

  const associations = await getAssociations(uuid);
  const index = associations.findIndex(a => a.did === did);
  if (index === -1) return false;

  const start = direction === 'up' ? index - 1 : index;
  if (start < 0 || start + 1 >= associations.length) return false;
  await swapPositions(uuid, associations[start], associations[start + 1], start);
  revalidatePath('/[locale]', 'page');
  revalidatePath('/[locale]/handles', 'page');
  revalidatePath('/[locale]/authentication', 'page');
  await refreshSession();
  return true;
}

export interface UpdateExpressLoginInput {
  enabled: boolean;
  targetDid?: string | null;
  delay?: ExpressDelay;
}

/**
 * Updates the session's express-login preference.
 */
export async function updateExpressLoginAction(
  input: UpdateExpressLoginInput | boolean,
): Promise<boolean> {
  const normalized: UpdateExpressLoginInput =
    typeof input === 'boolean' ? { enabled: input } : input;

  if (!normalized || typeof normalized.enabled !== 'boolean') return false;
  if (normalized.delay !== undefined && normalized.delay !== 'normal' && normalized.delay !== 'long') {
    return false;
  }
  if (normalized.targetDid != null && !didSchema.safeParse(normalized.targetDid).success) {
    return false;
  }

  const headerList = await headers();
  const ip = getClientIp(headerList);
  const limit = process.env.E2E_TEST === "true" ? 100 : 30;
  if (await isRateLimited(`action:settings:ip:${ip}`, limit, 60000)) {
    return false;
  }

  const uuid = await getSessionUuid();
  if (!uuid) return false;

  const associations = await getAssociations(uuid);
  if (
    normalized.targetDid != null &&
    associations &&
    !associations.some((assoc) => assoc.did === normalized.targetDid)
  ) {
    return false;
  }

  const targetDid =
    normalized.targetDid ??
    (associations && associations.length > 0 ? associations[0].did : null);
  const delay: ExpressDelay = normalized.delay ?? 'normal';

  await updateExpressLoginSetting(uuid, normalized.enabled, {
    expressTargetDid: targetDid,
    expressDelay: delay,
  });
  revalidatePath('/[locale]/handles', 'page');
  revalidatePath('/[locale]/authentication', 'page');
  await refreshSession();
  return true;
}

export async function checkShareTokenValidity(token: string): Promise<boolean> {
  const targetUuid = await getUuidByShareToken(token);
  return !!targetUuid;
}

export async function syncWithToken(token: string): Promise<{ success: boolean; error?: string }> {
  // IPベースのレート制限 (1分間に10回まで)
  const headerList = await headers();
  const ip = getClientIp(headerList);
  const limit = process.env.E2E_TEST === "true" ? 100 : 15;
  if (await isRateLimited(`action:sync:ip:${ip}`, limit, 60000)) {
    return { success: false, error: "Too many requests. Please try again later." };
  }

  const targetUuid = await getUuidByShareToken(token);

  if (!targetUuid) {
    return { success: false, error: 'invalid_token' };
  }

  // Delete the token immediately after consumption to prevent replay attacks
  await deleteShareToken(token);

  const sessionToken = await createSessionToken(targetUuid);
  const cookieStore = await cookies();

  // Clear any existing session before establishing a new one
  cookieStore.delete(SESSION_COOKIE_NAME);

  cookieStore.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  await refreshSession();
  return { success: true };
}

export async function initializeSession(): Promise<boolean> {
  // IPベースのレート制限 (1分間に10回まで)
  const headerList = await headers();
  const ip = getClientIp(headerList);
  const limit = process.env.E2E_TEST === "true" ? 100 : 15;
  if (await isRateLimited(`action:init:ip:${ip}`, limit, 60000)) {
    console.warn('[ServerAction:initializeSession] Rate limited for IP: %s', ip);
    return false;
  }

  const uuid = await getSessionUuid();
  if (uuid) {
    await setFedCmSessionCookie(uuid);
    return true;
  }

  let newUuid = crypto.randomUUID();
  let attempts = 0;
  
  while (attempts < 5) {
    const associations = await getAssociations(newUuid);
    if (associations.length === 0) break;
    newUuid = crypto.randomUUID();
    attempts++;
  }

  const sessionToken = await createSessionToken(newUuid);
  const cookieStore = await cookies();

  // Clear any existing session before establishing a new one
  cookieStore.delete(SESSION_COOKIE_NAME);

  cookieStore.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  await refreshSession();
  return true;
}

/**
 * DID から現在の検証ステータスを取得します。
 */
export async function getVerificationStatus(did: string) {
  const identity = await resolveIdentity(did);
  if (!identity || !identity.handle) return null;

  return await getVerifiedDomainFromDb(identity.handle);
}

/**
 * DID に紐づく認証済みドメインをすべて取得します。
 */
export async function getVerifiedDomains(did: string): Promise<VerifiedDomain[]> {
  return await getVerifiedDomainsByDid(did);
}


