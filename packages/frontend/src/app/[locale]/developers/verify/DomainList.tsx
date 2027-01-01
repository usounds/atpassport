'use client';

import { PortalLoading } from './PortalLoading';
import { AppInfoSourceSelector } from './AppInfoSourceSelector';
import { PortalHttpsField } from './PortalHttpsField';
import { PortalCategoryPicker } from './PortalCategoryPicker';
import {
  portalAddNavItem,
  portalDetailFooter,
  portalDetailHeader,
  portalDomainDetail,
  portalDomainNavItem,
  portalDomainSidebar,
  portalMasterDetail,
} from './portal-layout';
import {
  getAppInfoSources,
  getExternalAppInfoSources,
  normalizeAppInfoSources,
  sameAppInfoSources,
  type AppInfoSource,
  type ExternalAppInfoSource,
} from '@/lib/app-info-source';
import { isValidBoardingInput, stripHttpsPrefix, toHttpsUrl } from '@/lib/boarding-url';
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { cn } from 'cn';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  IconLoader2,
  IconPlus,
  IconRefresh,
  IconShieldCheck,
  IconTrash,
  IconWorld,
} from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import { NetAtpassportVerifyList } from '@/lexicons/index';
import { normalizeCategorySlugs } from '@/lib/atstore-category-types';
import { MAX_APP_NAME_LENGTH, MAX_DESCRIPTION_LENGTH } from '@/lib/domain-metadata-limits';

type AtStoreManagedDomain = NetAtpassportVerifyList.Domain & {
  atstoreOAuthClientId?: string;
  atstorePrivacyPolicyUrl?: string;
  atstoreTermsOfServiceUrl?: string;
  atstoreOAuthSyncedAt?: string;
};

interface FetchedOAuthMetadata {
  oauthClientId: string;
  appName: string;
  privacyPolicyUrl: string;
  termsOfServiceUrl: string;
}

export interface OAuthMetadataData {
  oauthClientId?: string | null;
  appName?: string | null;
  appUrl?: string | null;
  privacyPolicyUrl?: string | null;
  termsOfServiceUrl?: string | null;
}

export interface OAuthMetadataFetchResult {
  ok: boolean;
  metadata?: OAuthMetadataData | null;
  error?: string;
}

export type FetchOAuthMetadata = (
  domain: string,
  clientId: string,
) => Promise<OAuthMetadataFetchResult>;

const REVEAL_CLASS =
  'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-[420ms] motion-safe:ease-out motion-reduce:animate-none';

const HTTPS_INPUT_PROPS = {
  type: 'text' as const,
  inputMode: 'url' as const,
  autoCapitalize: 'none',
  autoCorrect: 'off',
  spellCheck: false,
};

function isUsableElement(element: HTMLElement | null): element is HTMLElement {
  if (!element || !element.isConnected) return false;
  if (element.closest('[inert]')) return false;
  if (element.hidden || element.closest('[hidden]')) return false;
  if (element.getAttribute('aria-hidden') === 'true') return false;
  if (element.hasAttribute('disabled')) return false;
  if ((element as HTMLButtonElement).disabled === true) return false;
  if (element.getAttribute('aria-disabled') === 'true') return false;
  if (typeof window !== 'undefined') {
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

function formatSyncedAt(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  } catch {
    return value;
  }
}

type EditableField =
  | 'oauthClientId'
  | 'privacyPolicyUrl'
  | 'termsOfServiceUrl'
  | 'appName'
  | 'description'
  | 'categorySlugs'
  | 'boardingUrl'
  | 'externalEnabled'
  | 'selectedSources'
  | 'isPublic'
  | 'boardingEnabled';

function createEmptyDirtyFields(): Record<EditableField, boolean> {
  return {
    oauthClientId: false,
    privacyPolicyUrl: false,
    termsOfServiceUrl: false,
    appName: false,
    description: false,
    categorySlugs: false,
    boardingUrl: false,
    externalEnabled: false,
    selectedSources: false,
    isPublic: false,
    boardingEnabled: false,
  };
}

export interface DomainSettingsPatch {
  appInfoSources?: AppInfoSource[];
  appName?: string | null;
  isPublic?: boolean;
  privacyPolicyUrl?: string | null;
  termsOfServiceUrl?: string | null;
  oauthClientId?: string | null;
  description?: string | null;
  categorySlugs?: string[] | null;
  boardingUrl?: string | null;
  syncMetadata?: boolean;
  expectedOAuthClientId?: string;
}

interface DomainListProps {
  domains: NetAtpassportVerifyList.Domain[];
  categories?: string[];
  onWithdraw: (domain: string) => void;
  onUpdateSettings: (domain: string, patch: DomainSettingsPatch) => Promise<boolean>;
  onFetchOAuthMetadata?: FetchOAuthMetadata;
  loading?: boolean;
  listLoading?: boolean;
  addNewView?: React.ReactNode;
  isAdding?: boolean;
  onAddNewChange?: (adding: boolean) => void;
  selectedDomainName?: string | null;
  onSelectDomain?: (domain: string) => void;
}

function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col gap-3 border-t border-border pt-6 first:border-t-0 first:pt-0"
    >
      <h3 className="m-0 text-base leading-snug font-semibold">{title}</h3>
      {children}
    </section>
  );
}

interface TextFieldProps extends ComponentProps<typeof Input> {
  label: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
}

const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  {
    label,
    description,
    error,
    id,
    className,
    'aria-describedby': ariaDescribedBy,
    'aria-invalid': ariaInvalid,
    ...inputProps
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const descriptionId = `${inputId}-description`;
  const errorId = `${inputId}-error`;
  const describedBy = [
    ariaDescribedBy,
    description ? descriptionId : undefined,
    error ? errorId : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={inputId}>{label}</Label>
      <Input
        ref={ref}
        id={inputId}
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : ariaInvalid}
        className={cn(
          'read-only:cursor-default read-only:bg-muted read-only:text-muted-foreground',
          className,
        )}
        {...inputProps}
      />
      {description ? (
        <p id={descriptionId} className="m-0 text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="m-0 text-sm leading-relaxed text-destructive-subtle-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
});

interface TextareaFieldProps extends ComponentProps<typeof Textarea> {
  label: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
}

function TextareaField({
  label,
  description,
  error,
  id,
  className,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  ...textareaProps
}: TextareaFieldProps) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const descriptionId = `${textareaId}-description`;
  const errorId = `${textareaId}-error`;
  const describedBy = [
    ariaDescribedBy,
    description ? descriptionId : undefined,
    error ? errorId : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={textareaId}>{label}</Label>
      <Textarea
        id={textareaId}
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : ariaInvalid}
        className={className}
        {...textareaProps}
      />
      {description ? (
        <p id={descriptionId} className="m-0 text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="m-0 text-sm leading-relaxed text-destructive-subtle-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function toChangedNullableUpdate(nextVal: string, prevVal?: string): string | null | undefined {
  const next = nextVal.trim();
  const prev = (prevVal ?? '').trim();
  if (next === prev) return undefined;
  return next === '' ? null : next;
}

interface DomainSettingsPanelProps {
  domain: NetAtpassportVerifyList.Domain;
  allDomains: NetAtpassportVerifyList.Domain[];
  categories: string[];
  loading?: boolean;
  onUpdateSettings: (domain: string, patch: DomainSettingsPatch) => Promise<boolean>;
  onFetchOAuthMetadata?: FetchOAuthMetadata;
  onRequestWithdraw: (domain: string, trigger: HTMLButtonElement) => void;
}

function DomainSettingsPanel({
  domain,
  allDomains,
  categories,
  loading,
  onUpdateSettings,
  onFetchOAuthMetadata,
  onRequestWithdraw,
}: DomainSettingsPanelProps) {
  const t = useTranslations('Developers');
  const locale = useLocale();
  const listInDirectoryId = useId();
  const boardingToggleId = useId();
  const oauthClientDescriptionId = useId();
  const oauthClientErrorId = useId();
  const savedExternal = getExternalAppInfoSources(domain);
  const savedSources = getAppInfoSources(domain);
  const savedManualCategorySlugs = Array.isArray(domain.categorySlugs)
    ? normalizeCategorySlugs(domain.categorySlugs)
    : [];
  const savedManualAppName = domain.manualAppName ?? (savedExternal.length === 0 ? (domain.appName ?? '') : '');
  const savedOauthClientId = stripHttpsPrefix(domain.oauthClientId ?? '');
  const savedOauthClientUrl = toHttpsUrl(savedOauthClientId);
  const savedBoardingUrl = stripHttpsPrefix(domain.boardingUrl ?? '');

  const [checkingSource, setCheckingSource] = useState(false);
  const [externalEnabled, setExternalEnabled] = useState(savedExternal.length > 0);
  const [selectedSources, setSelectedSources] = useState<ExternalAppInfoSource[]>(savedExternal);
  const [sourceValidationError, setSourceValidationError] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(!!domain.isPublic);
  const [boardingEnabled, setBoardingEnabled] = useState(Boolean(domain.boardingUrl));
  const [appName, setAppName] = useState(savedManualAppName);
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState(domain.privacyPolicyUrl ?? '');
  const [termsOfServiceUrl, setTermsOfServiceUrl] = useState(domain.termsOfServiceUrl ?? '');
  const [oauthClientId, setOauthClientId] = useState(savedOauthClientId);
  const [description, setDescription] = useState(domain.description ?? '');
  const [categorySlugs, setCategorySlugs] = useState<string[]>(savedManualCategorySlugs);
  const [boardingUrl, setBoardingUrl] = useState(savedBoardingUrl);
  const [boardingUrlError, setBoardingUrlError] = useState<string | null>(null);
  const [oauthFetching, setOauthFetching] = useState(false);
  const [oauthFetchTargetClientId, setOauthFetchTargetClientId] = useState<string | null>(null);
  const [oauthMetadata, setOauthMetadata] = useState<FetchedOAuthMetadata | null>(null);
  const [oauthMetadataClientId, setOauthMetadataClientId] = useState<string | null>(null);
  const [oauthFetchError, setOauthFetchError] = useState<string | null>(null);
  const [oauthFetchErrorClientId, setOauthFetchErrorClientId] = useState<string | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [dirtyFields, setDirtyFields] = useState<Record<EditableField, boolean>>(createEmptyDirtyFields);
  const boardingUrlRef = useRef<HTMLInputElement>(null);
  const privacyPolicyRef = useRef<HTMLInputElement>(null);
  const termsOfServiceRef = useRef<HTMLInputElement>(null);
  const oauthFetchInFlightRef = useRef<string | null>(null);
  const oauthFetchRequestRef = useRef(0);
  const currentOauthClientUrlRef = useRef('');

  const effectiveExternalEnabled = dirtyFields.externalEnabled
    ? externalEnabled
    : savedExternal.length > 0;
  const effectiveSelectedSources = dirtyFields.selectedSources ? selectedSources : savedExternal;
  const effectiveIsPublic = dirtyFields.isPublic ? isPublic : !!domain.isPublic;
  const effectiveBoardingEnabled = dirtyFields.boardingEnabled ? boardingEnabled : Boolean(domain.boardingUrl);
  const effectiveAppName = dirtyFields.appName ? appName : savedManualAppName;
  const effectiveDescription = dirtyFields.description ? description : (domain.description ?? '');
  const effectiveCategorySlugs = dirtyFields.categorySlugs ? categorySlugs : savedManualCategorySlugs;
  const effectiveBoardingUrl = dirtyFields.boardingUrl ? boardingUrl : savedBoardingUrl;
  const oauthClientInputValue = dirtyFields.oauthClientId ? oauthClientId : savedOauthClientId;
  const clientInputDiverged = toHttpsUrl(oauthClientInputValue) !== savedOauthClientUrl;
  const privacyPolicyInputValue = dirtyFields.privacyPolicyUrl
    ? privacyPolicyUrl
    : (clientInputDiverged ? '' : (domain.privacyPolicyUrl ?? ''));
  const termsOfServiceInputValue = dirtyFields.termsOfServiceUrl
    ? termsOfServiceUrl
    : (clientInputDiverged ? '' : (domain.termsOfServiceUrl ?? ''));

  const markDirty = (field: EditableField) => {
    setDirtyFields((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  };

  const resetForm = () => {
    oauthFetchRequestRef.current += 1;
    oauthFetchInFlightRef.current = null;
    setOauthFetching(false);
    setOauthFetchTargetClientId(null);
    setOauthMetadata(null);
    setOauthMetadataClientId(null);
    setOauthFetchError(null);
    setOauthFetchErrorClientId(null);
    setPolicyError(null);
    setDirtyFields(createEmptyDirtyFields());
    setExternalEnabled(savedExternal.length > 0);
    setSelectedSources(savedExternal);
    setSourceValidationError(null);
    setIsPublic(!!domain.isPublic);
    setBoardingEnabled(Boolean(domain.boardingUrl));
    setAppName(savedManualAppName);
    setPrivacyPolicyUrl(domain.privacyPolicyUrl ?? '');
    setTermsOfServiceUrl(domain.termsOfServiceUrl ?? '');
    setOauthClientId(savedOauthClientId);
    setDescription(domain.description ?? '');
    setCategorySlugs(savedManualCategorySlugs);
    setBoardingUrl(savedBoardingUrl);
    setBoardingUrlError(null);
  };

  const isOauthManaged = oauthClientInputValue.trim() !== '';
  const currentOauthClientUrl = toHttpsUrl(oauthClientInputValue);
  useEffect(() => {
    currentOauthClientUrlRef.current = currentOauthClientUrl;
  }, [currentOauthClientUrl]);
  const activeOauthMetadata = oauthMetadata
    && currentOauthClientUrl !== ''
    && oauthMetadataClientId === currentOauthClientUrl
    ? oauthMetadata
    : null;
  const activeOauthFetchError = oauthFetchError
    && oauthFetchErrorClientId === currentOauthClientUrl
    ? oauthFetchError
    : null;
  const oauthFetchingActive = oauthFetching
    && oauthFetchTargetClientId === currentOauthClientUrl;
  const oauthClientIdChanged = currentOauthClientUrl !== savedOauthClientUrl;
  const nextOauthClientIdPatch = toChangedNullableUpdate(currentOauthClientUrl, domain.oauthClientId);
  const currentSources: AppInfoSource[] =
    effectiveExternalEnabled ? normalizeAppInfoSources(effectiveSelectedSources) : ['manual'];
  const effectiveAppInfoSources =
    effectiveIsPublic && !sameAppInfoSources(currentSources, savedSources)
      ? currentSources
      : savedSources;
  const effectiveManualOauthClientId = nextOauthClientIdPatch !== undefined
    ? nextOauthClientIdPatch
    : (domain.oauthClientId ?? null);
  const showManualDirectoryFields = effectiveIsPublic && !effectiveExternalEnabled;
  const atStoreDomain = domain as AtStoreManagedDomain;
  const atStoreSyncedPrivacyPolicyUrl = (atStoreDomain.atstorePrivacyPolicyUrl ?? '').trim();
  const atStoreSyncedTermsOfServiceUrl = (atStoreDomain.atstoreTermsOfServiceUrl ?? '').trim();
  const atStoreOAuthSyncedAt = atStoreDomain.atstoreOAuthSyncedAt;
  const hasAtStoreOAuthMetadata = Boolean(
    atStoreDomain.atstoreOAuthClientId && atStoreOAuthSyncedAt,
  );
  const useAtStoreOAuthView =
    effectiveAppInfoSources.includes('atstore') &&
    !effectiveManualOauthClientId &&
    hasAtStoreOAuthMetadata;
  const atStoreOAuthLoading =
    effectiveAppInfoSources.includes('atstore') &&
    !effectiveManualOauthClientId &&
    !hasAtStoreOAuthMetadata &&
    Boolean(domain.externalAppInfoStale);
  const atStoreClientId = stripHttpsPrefix(atStoreDomain.atstoreOAuthClientId ?? '');
  const metadataPrivacyPolicyUrl = (activeOauthMetadata?.privacyPolicyUrl ?? '').trim();
  const metadataTermsOfServiceUrl = (activeOauthMetadata?.termsOfServiceUrl ?? '').trim();
  const metadataPoliciesReady = Boolean(metadataPrivacyPolicyUrl && metadataTermsOfServiceUrl);
  const atStorePrivacySynced = useAtStoreOAuthView && Boolean(atStoreSyncedPrivacyPolicyUrl);
  const atStoreTermsSynced = useAtStoreOAuthView && Boolean(atStoreSyncedTermsOfServiceUrl);
  const metadataPrivacyReadOnly = !useAtStoreOAuthView && Boolean(metadataPrivacyPolicyUrl);
  const metadataTermsReadOnly = !useAtStoreOAuthView && Boolean(metadataTermsOfServiceUrl);
  const privacyPolicyReadOnly = useAtStoreOAuthView ? atStorePrivacySynced : metadataPrivacyReadOnly;
  const termsPolicyReadOnly = useAtStoreOAuthView ? atStoreTermsSynced : metadataTermsReadOnly;
  const effectivePrivacyPolicyUrl = useAtStoreOAuthView
    ? (atStorePrivacySynced ? atStoreSyncedPrivacyPolicyUrl : privacyPolicyInputValue.trim())
    : (metadataPrivacyReadOnly ? metadataPrivacyPolicyUrl : privacyPolicyInputValue.trim());
  const effectiveTermsOfServiceUrl = useAtStoreOAuthView
    ? (atStoreTermsSynced ? atStoreSyncedTermsOfServiceUrl : termsOfServiceInputValue.trim())
    : (metadataTermsReadOnly ? metadataTermsOfServiceUrl : termsOfServiceInputValue.trim());

  const buildPatch = (): DomainSettingsPatch => {
    const patch: DomainSettingsPatch = {};

    if (effectiveIsPublic && !sameAppInfoSources(currentSources, savedSources)) patch.appInfoSources = currentSources;
    if (effectiveIsPublic !== !!domain.isPublic) patch.isPublic = effectiveIsPublic;

    if (nextOauthClientIdPatch !== undefined) patch.oauthClientId = nextOauthClientIdPatch;

    const nextAppName = toChangedNullableUpdate(effectiveAppName, savedManualAppName);
    if (nextAppName !== undefined) patch.appName = nextAppName;

    const nextDescription = toChangedNullableUpdate(effectiveDescription, domain.description);
    if (nextDescription !== undefined) patch.description = nextDescription;

    if (JSON.stringify(effectiveCategorySlugs) !== JSON.stringify(savedManualCategorySlugs)) {
      patch.categorySlugs = effectiveCategorySlugs;
    }

    if (!effectiveBoardingEnabled) {
      if (domain.boardingUrl) {
        patch.boardingUrl = null;
      }
    } else {
      const nextBoardingUrl = toChangedNullableUpdate(toHttpsUrl(effectiveBoardingUrl), domain.boardingUrl);
      if (nextBoardingUrl !== undefined) patch.boardingUrl = nextBoardingUrl;
    }

    if (dirtyFields.privacyPolicyUrl && !privacyPolicyReadOnly) {
      patch.privacyPolicyUrl = privacyPolicyInputValue.trim() || null;
    }
    if (dirtyFields.termsOfServiceUrl && !termsPolicyReadOnly) {
      patch.termsOfServiceUrl = termsOfServiceInputValue.trim() || null;
    }

    if (activeOauthMetadata && !oauthClientIdChanged) {
      patch.syncMetadata = true;
      patch.expectedOAuthClientId = activeOauthMetadata.oauthClientId;
    }

    return patch;
  };

  const pendingPatch = buildPatch();
  const hasChanges =
    Object.keys(pendingPatch).length > 0 ||
    (effectiveIsPublic && effectiveExternalEnabled && effectiveSelectedSources.length === 0) ||
    (effectiveBoardingEnabled && !domain.boardingUrl);

  const saveSettings = async () => {
    if (atStoreOAuthLoading) return;
    if (effectiveIsPublic && effectiveExternalEnabled && effectiveSelectedSources.length === 0) {
      setSourceValidationError(t('app_info_source_required'));
      return;
    }

    const trimmedBoardingInput = effectiveBoardingUrl.trim();
    const patch = buildPatch();

    if (effectiveBoardingEnabled) {
      if (!isValidBoardingInput(effectiveBoardingUrl, domain.domain)) {
        setBoardingUrlError(t(trimmedBoardingInput ? 'invalid_boarding_url' : 'boarding_url_required'));
        boardingUrlRef.current?.focus();
        return;
      }
      if (!effectivePrivacyPolicyUrl || !effectiveTermsOfServiceUrl) {
        setPolicyError(t('policy_required'));
        if (!effectivePrivacyPolicyUrl && !privacyPolicyReadOnly) {
          privacyPolicyRef.current?.focus();
        } else if (!effectiveTermsOfServiceUrl && !termsPolicyReadOnly) {
          termsOfServiceRef.current?.focus();
        }
        return;
      }
    }

    setPolicyError(null);
    if (Object.keys(patch).length === 0) return;
    await onUpdateSettings(domain.domain, patch);
  };

  const oauthFetchErrorMessage = (code?: string) => {
    switch (code) {
      case 'invalid_oauth_client_id':
        return t('invalid_oauth_client_id');
      case 'oauth_metadata_fetch_failed':
        return t('oauth_metadata_fetch_failed');
      case 'invalid_oauth_metadata':
      case 'oauth_metadata_invalid':
        return t('invalid_oauth_metadata');
      case 'not_found':
        return t('domain_not_found');
      case 'rate_limited':
        return t('rate_limited');
      case 'unauthorized':
        return t('unauthorized');
      case 'forbidden':
        return t('forbidden');
      case 'invalid_request':
        return t('invalid_request');
      default:
        return t('oauth_metadata_fetch_failed');
    }
  };

  const updateOAuthClientId = (value: string) => {
    const nextClientId = stripHttpsPrefix(value);
    oauthFetchRequestRef.current += 1;
    oauthFetchInFlightRef.current = null;
    setOauthFetching(false);
    setOauthFetchTargetClientId(null);
    setOauthClientId(nextClientId);
    markDirty('oauthClientId');
    setOauthMetadata(null);
    setOauthMetadataClientId(null);
    setOauthFetchError(null);
    setOauthFetchErrorClientId(null);
    setPolicyError(null);
  };

  const handleOAuthClientChange = (value: string) => updateOAuthClientId(value);

  const clearOAuthClientId = () => updateOAuthClientId('');

  const fetchOAuthMetadata = async () => {
    if (loading || !onFetchOAuthMetadata) return;
    const clientId = toHttpsUrl(oauthClientInputValue);
    if (!clientId) return;
    if (oauthFetchInFlightRef.current === clientId) return;

    oauthFetchInFlightRef.current = clientId;
    const requestId = ++oauthFetchRequestRef.current;
    setOauthFetching(true);
    setOauthFetchTargetClientId(clientId);
    setOauthFetchError(null);
    setOauthFetchErrorClientId(null);
    setPolicyError(null);

    try {
      const result = await onFetchOAuthMetadata(domain.domain, clientId);
      if (requestId !== oauthFetchRequestRef.current) return;
      if (currentOauthClientUrlRef.current !== clientId) return;

      if (result.ok && result.metadata) {
        setOauthMetadata({
          oauthClientId: (result.metadata.oauthClientId ?? '').trim() || clientId,
          appName: result.metadata.appName ?? '',
          privacyPolicyUrl: result.metadata.privacyPolicyUrl ?? '',
          termsOfServiceUrl: result.metadata.termsOfServiceUrl ?? '',
        });
        setOauthMetadataClientId(clientId);
        setOauthFetchError(null);
        setOauthFetchErrorClientId(null);
      } else {
        setOauthMetadata(null);
        setOauthMetadataClientId(null);
        setOauthFetchError(oauthFetchErrorMessage(result.error));
        setOauthFetchErrorClientId(clientId);
      }
    } catch {
      if (requestId !== oauthFetchRequestRef.current) return;
      if (currentOauthClientUrlRef.current !== clientId) return;
      setOauthMetadata(null);
      setOauthMetadataClientId(null);
      setOauthFetchError(t('oauth_metadata_fetch_failed'));
      setOauthFetchErrorClientId(clientId);
    } finally {
      if (requestId === oauthFetchRequestRef.current) {
        oauthFetchInFlightRef.current = null;
        setOauthFetching(false);
        setOauthFetchTargetClientId(null);
      }
    }
  };

  return (
    <>
      <div className={portalDetailHeader}>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2
            className="m-0 min-w-0 text-xl leading-snug font-semibold [overflow-wrap:anywhere]"
            tabIndex={-1}
          >
            {domain.domain}
          </h2>
          {domain.appName && (
            <span className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {domain.appName}
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="shrink-0"
          aria-label={`${t('cancel_verification')} · ${domain.domain}`}
          disabled={loading}
          onClick={(event) => onRequestWithdraw(domain.domain, event.currentTarget)}
        >
          <IconTrash size={16} strokeWidth={1.75} aria-hidden="true" />
          {t('cancel_verification')}
        </Button>
      </div>

      <div className="flex flex-col gap-6">
        <SettingsSection title={t('directory_listing_section')}>
          <div className="flex items-center gap-2">
            <Switch
              id={listInDirectoryId}
              checked={effectiveIsPublic}
              disabled={loading}
              onCheckedChange={(checked) => {
                markDirty('isPublic');
                setIsPublic(checked);
                if (!checked) setSourceValidationError(null);
              }}
            />
            <Label htmlFor={listInDirectoryId}>{t('list_in_directory')}</Label>
          </div>
          {effectiveIsPublic && (
            <AppInfoSourceSelector
              key={domain.domain}
              domain={domain.domain}
              method={domain.method === 'dns' ? 'dns' : domain.method === 'file' ? 'file' : 'oauth'}
              externalEnabled={effectiveExternalEnabled}
              selectedSources={effectiveSelectedSources}
              disabled={loading}
              validationError={sourceValidationError}
              onExternalEnabledChange={(enabled) => {
                markDirty('externalEnabled');
                setExternalEnabled(enabled);
                setSourceValidationError(null);
              }}
              onSelectedSourcesChange={(sources) => {
                markDirty('selectedSources');
                setSelectedSources(sources);
                if (sources.length > 0) setSourceValidationError(null);
              }}
              onChecking={setCheckingSource}
            />
          )}
          {showManualDirectoryFields && (
            <TextField
              label={t('app_name_label')}
              description={`${effectiveAppName.length} / ${MAX_APP_NAME_LENGTH}`}
              placeholder={t('app_name_placeholder')}
              value={effectiveAppName}
              disabled={loading}
              onChange={(event) => {
                markDirty('appName');
                setAppName(event.currentTarget.value.slice(0, MAX_APP_NAME_LENGTH));
              }}
              maxLength={MAX_APP_NAME_LENGTH}
            />
          )}
          {showManualDirectoryFields && (
            <TextareaField
              label={t('description_label')}
              description={`${effectiveDescription.length} / ${MAX_DESCRIPTION_LENGTH}`}
              placeholder={t('description_placeholder')}
              value={effectiveDescription}
              disabled={loading}
              onChange={(event) => {
                markDirty('description');
                setDescription(event.currentTarget.value.slice(0, MAX_DESCRIPTION_LENGTH));
              }}
              maxLength={MAX_DESCRIPTION_LENGTH}
              rows={3}
              className="max-h-60"
            />
          )}
          {showManualDirectoryFields && (
            <PortalCategoryPicker
              categories={categories}
              allDomains={allDomains}
              value={normalizeCategorySlugs(effectiveCategorySlugs)}
              disabled={loading}
              onChange={(value) => {
                markDirty('categorySlugs');
                setCategorySlugs(normalizeCategorySlugs(value));
              }}
            />
          )}
        </SettingsSection>

        <SettingsSection title={t('oauth_metadata_section')}>
          {atStoreOAuthLoading ? (
            <div className="flex flex-col gap-3" role="status" aria-live="polite" aria-busy="true">
              <div className="flex items-start gap-2.5">
                <Skeleton
                  className="size-[18px] shrink-0 rounded-full motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="m-0 text-sm leading-snug font-semibold">{t('oauth_metadata_loading')}</p>
                  <Skeleton
                    className="h-[11px] w-[48%] max-w-full rounded-md motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-3" aria-hidden="true">
                {[0, 1, 2].map((index) => (
                  <div key={index} className="flex flex-col gap-1.5">
                    <Skeleton
                      className={cn(
                        'h-[10px] rounded-md motion-reduce:animate-none',
                        index === 0 ? 'w-[132px]' : 'w-[112px]',
                      )}
                    />
                    <Skeleton className="h-9 rounded-md motion-reduce:animate-none" />
                  </div>
                ))}
              </div>
            </div>
          ) : useAtStoreOAuthView ? (
            <>
              <Alert variant="info" role="note" className="items-start">
                <IconShieldCheck size={18} strokeWidth={1.75} aria-hidden="true" />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="m-0 text-sm leading-snug font-semibold">{t('oauth_managed_by_atstore')}</p>
                  <p className="m-0 text-xs leading-relaxed text-muted-foreground">
                    {t('oauth_synced_preview')}
                  </p>
                </div>
              </Alert>
              <div className="flex min-w-0 flex-col gap-4">
                <PortalHttpsField
                  {...HTTPS_INPUT_PROPS}
                  label={t('oauth_client_id_label')}
                  value={atStoreClientId}
                  placeholder="—"
                  readOnly
                  disabled={loading}
                  className="read-only:bg-muted read-only:text-muted-foreground"
                />
                {atStorePrivacySynced ? (
                  <TextField
                    label={t('privacy_policy_url')}
                    description={t('oauth_synced_from_atstore')}
                    value={atStoreSyncedPrivacyPolicyUrl}
                    placeholder="—"
                    readOnly
                    disabled={loading}
                  />
                ) : (
                  <TextField
                    ref={privacyPolicyRef}
                    label={t('privacy_policy_url')}
                    description={t('oauth_atstore_policy_missing')}
                    placeholder="https://example.com/legal/privacy"
                    value={privacyPolicyInputValue}
                    disabled={loading}
                    onChange={(event) => {
                      markDirty('privacyPolicyUrl');
                      setPrivacyPolicyUrl(event.currentTarget.value);
                      setPolicyError(null);
                    }}
                    type="url"
                    aria-invalid={Boolean(policyError) && !effectivePrivacyPolicyUrl}
                    aria-describedby={policyError ? 'policy-required-error' : undefined}
                  />
                )}
                {atStoreTermsSynced ? (
                  <TextField
                    label={t('terms_of_service_url')}
                    description={t('oauth_synced_from_atstore')}
                    value={atStoreSyncedTermsOfServiceUrl}
                    placeholder="—"
                    readOnly
                    disabled={loading}
                  />
                ) : (
                  <TextField
                    ref={termsOfServiceRef}
                    label={t('terms_of_service_url')}
                    description={t('oauth_atstore_policy_missing')}
                    placeholder="https://example.com/legal/terms"
                    value={termsOfServiceInputValue}
                    disabled={loading}
                    onChange={(event) => {
                      markDirty('termsOfServiceUrl');
                      setTermsOfServiceUrl(event.currentTarget.value);
                      setPolicyError(null);
                    }}
                    type="url"
                    aria-invalid={Boolean(policyError) && !effectiveTermsOfServiceUrl}
                    aria-describedby={policyError ? 'policy-required-error' : undefined}
                  />
                )}
              </div>
              {atStoreOAuthSyncedAt && (
                <p className="m-0 text-xs text-muted-foreground">
                  {t('oauth_synced_at')}: {formatSyncedAt(atStoreOAuthSyncedAt, locale)}
                </p>
              )}
            </>
          ) : (
            <>
              <div className="flex min-w-0 flex-col gap-2" aria-busy={oauthFetchingActive || undefined}>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-0 flex-1 basis-[16rem]">
                    <PortalHttpsField
                      {...HTTPS_INPUT_PROPS}
                      label={t('oauth_client_id_label')}
                      aria-describedby={[
                        oauthClientDescriptionId,
                        activeOauthFetchError ? oauthClientErrorId : undefined,
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-invalid={activeOauthFetchError ? true : undefined}
                      placeholder="example.com/client-metadata.json"
                      value={oauthClientInputValue}
                      disabled={loading}
                      onChange={(event) => handleOAuthClientChange(event.currentTarget.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="default"
                    className="w-full shrink-0 min-[30.0625rem]:w-auto"
                    disabled={
                      loading
                      || oauthFetchingActive
                      || !oauthClientInputValue.trim()
                      || !onFetchOAuthMetadata
                    }
                    aria-busy={oauthFetchingActive || undefined}
                    onClick={() => void fetchOAuthMetadata()}
                  >
                    {oauthFetchingActive ? (
                      <IconLoader2
                        size={16}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="animate-spin motion-reduce:animate-none"
                      />
                    ) : (
                      <IconRefresh size={16} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    {t('oauth_fetch')}
                  </Button>
                </div>
                <p
                  id={oauthClientDescriptionId}
                  className="m-0 text-sm leading-relaxed text-muted-foreground"
                >
                  {t('oauth_client_id_description')}
                </p>
                {activeOauthFetchError ? (
                  <p
                    id={oauthClientErrorId}
                    role="alert"
                    className="m-0 text-sm leading-relaxed text-destructive-subtle-foreground"
                  >
                    {activeOauthFetchError}
                  </p>
                ) : null}
              </div>
              {oauthClientInputValue && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={loading || oauthFetchingActive}
                  onClick={clearOAuthClientId}
                  className="-mt-1 self-end"
                >
                  {t('clear')}
                </Button>
              )}
              {activeOauthMetadata && (
                <div
                  className="flex flex-col gap-2.5 rounded-lg border border-border bg-muted/40 p-3"
                  aria-live="polite"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="m-0 text-xs font-semibold">{t('oauth_fetch_result')}</p>
                    <Badge variant={metadataPoliciesReady ? 'success' : 'warning'}>
                      {t(metadataPoliciesReady ? 'oauth_policies_ready' : 'oauth_policies_missing')}
                    </Badge>
                  </div>
                  <dl className="m-0 grid gap-2">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-[11px] leading-[1.4] font-semibold text-muted-foreground">
                        {t('app_name_label')}
                      </dt>
                      <dd className="m-0 text-xs leading-normal [overflow-wrap:anywhere]">
                        {activeOauthMetadata.appName || '—'}
                      </dd>
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-[11px] leading-[1.4] font-semibold text-muted-foreground">
                        {t('terms_of_service_url')}
                      </dt>
                      <dd className="m-0 font-mono text-[11.5px] leading-normal [overflow-wrap:anywhere]">
                        <bdi dir="ltr">{activeOauthMetadata.termsOfServiceUrl || '—'}</bdi>
                      </dd>
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-[11px] leading-[1.4] font-semibold text-muted-foreground">
                        {t('privacy_policy_url')}
                      </dt>
                      <dd className="m-0 font-mono text-[11.5px] leading-normal [overflow-wrap:anywhere]">
                        <bdi dir="ltr">{activeOauthMetadata.privacyPolicyUrl || '—'}</bdi>
                      </dd>
                    </div>
                  </dl>
                  <p className="m-0 text-xs text-muted-foreground">
                    {metadataPoliciesReady ? t('policy_managed_by_oauth') : t('oauth_policy_fallback_hint')}
                  </p>
                </div>
              )}
              {!activeOauthMetadata && isOauthManaged && (
                <p className="m-0 text-xs text-muted-foreground">{t('oauth_policy_fallback_hint')}</p>
              )}
              <div className="flex min-w-0 flex-col gap-4">
                {metadataPrivacyReadOnly ? (
                  <TextField
                    label={t('privacy_policy_url')}
                    description={t('oauth_synced_from_metadata')}
                    value={metadataPrivacyPolicyUrl}
                    placeholder="—"
                    readOnly
                    disabled={loading}
                  />
                ) : (
                  <TextField
                    ref={privacyPolicyRef}
                    label={t('privacy_policy_url')}
                    description={t('policy_url_description')}
                    placeholder="https://example.com/legal/privacy"
                    value={privacyPolicyInputValue}
                    disabled={loading}
                    onChange={(event) => {
                      markDirty('privacyPolicyUrl');
                      setPrivacyPolicyUrl(event.currentTarget.value);
                      setPolicyError(null);
                    }}
                    type="url"
                    aria-invalid={Boolean(policyError) && !effectivePrivacyPolicyUrl}
                    aria-describedby={policyError ? 'policy-required-error' : undefined}
                  />
                )}
                {metadataTermsReadOnly ? (
                  <TextField
                    label={t('terms_of_service_url')}
                    description={t('oauth_synced_from_metadata')}
                    value={metadataTermsOfServiceUrl}
                    placeholder="—"
                    readOnly
                    disabled={loading}
                  />
                ) : (
                  <TextField
                    ref={termsOfServiceRef}
                    label={t('terms_of_service_url')}
                    description={t('policy_url_description')}
                    placeholder="https://example.com/legal/terms"
                    value={termsOfServiceInputValue}
                    disabled={loading}
                    onChange={(event) => {
                      markDirty('termsOfServiceUrl');
                      setTermsOfServiceUrl(event.currentTarget.value);
                      setPolicyError(null);
                    }}
                    type="url"
                    aria-invalid={Boolean(policyError) && !effectiveTermsOfServiceUrl}
                    aria-describedby={policyError ? 'policy-required-error' : undefined}
                  />
                )}
              </div>
            </>
          )}
          {policyError && (
            <p
              id="policy-required-error"
              role="alert"
              className="m-0 text-sm leading-relaxed text-destructive-subtle-foreground"
            >
              {policyError}
            </p>
          )}
        </SettingsSection>

        <SettingsSection title={t('boarding_section')}>
          <div className="flex items-center gap-2">
            <Switch
              id={boardingToggleId}
              checked={effectiveBoardingEnabled}
              disabled={loading}
              onCheckedChange={(checked) => {
                markDirty('boardingEnabled');
                setBoardingEnabled(checked);
                setBoardingUrlError(null);
                setPolicyError(null);
              }}
            />
            <Label htmlFor={boardingToggleId}>{t('boarding_enable_toggle')}</Label>
          </div>

          {effectiveBoardingEnabled && (
            <PortalHttpsField
              {...HTTPS_INPUT_PROPS}
              ref={boardingUrlRef}
              label={t('boarding_url_label')}
              description={t('boarding_url_description')}
              placeholder="example.com/callback"
              disabled={loading}
              required
              error={boardingUrlError ?? undefined}
              value={effectiveBoardingUrl}
              onChange={(event) => {
                markDirty('boardingUrl');
                setBoardingUrl(stripHttpsPrefix(event.currentTarget.value));
                setBoardingUrlError(null);
              }}
            />
          )}
        </SettingsSection>
      </div>

      <div className={portalDetailFooter}>
        <Button
          type="button"
          variant="outline"
          onClick={resetForm}
          disabled={!hasChanges || loading}
        >
          {t('cancel')}
        </Button>
        <Button
          type="button"
          onClick={() => void saveSettings()}
          disabled={loading || !hasChanges || checkingSource || oauthFetchingActive || atStoreOAuthLoading}
          aria-busy={loading ? true : undefined}
        >
          {loading ? (
            <IconLoader2
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="animate-spin motion-reduce:animate-none"
            />
          ) : null}
          {t('save')}
        </Button>
      </div>
    </>
  );
}

export function DomainList({
  domains,
  categories = [],
  onWithdraw,
  onUpdateSettings,
  onFetchOAuthMetadata,
  loading,
  listLoading,
  addNewView,
  isAdding,
  onAddNewChange,
  selectedDomainName,
  onSelectDomain,
}: DomainListProps) {
  const t = useTranslations('Developers');
  const [internalSelectedDomain, setInternalSelectedDomain] = useState<string | null>(null);
  const [internalAdding, setInternalAdding] = useState(false);
  const [withdrawDomain, setWithdrawDomain] = useState<string | null>(null);
  const [panelRevision, setPanelRevision] = useState(0);
  const [animateReveal] = useState(() => domains.length === 0);
  const [focusTick, setFocusTick] = useState(0);

  const adding = isAdding ?? internalAdding;
  const activeDomainName = selectedDomainName !== undefined ? selectedDomainName : internalSelectedDomain;
  const selectedDomain = domains.find((d) => d.domain === activeDomainName) ?? domains[0];
  const selectedDomainNameValue = selectedDomain?.domain;
  const showListOverlay = Boolean(listLoading) && domains.length > 0;

  const contentRef = useRef<HTMLDivElement>(null);
  const detailPaneRef = useRef<HTMLDivElement>(null);
  const loadingStatusRef = useRef<HTMLDivElement>(null);
  const loadingReturnFocusRef = useRef<HTMLElement | null>(null);
  const lastFocusedInContentRef = useRef<HTMLElement | null>(null);
  const pendingDetailFocusRef = useRef<
    { kind: 'add' } | { kind: 'select'; domain: string } | null
  >(null);
  const restoreFocusAfterSaveRef = useRef(false);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const withdrawOriginRef = useRef<HTMLElement | null>(null);
  const withdrawFocusAnchorRef = useRef<HTMLElement | null>(null);
  const withdrawCloseReasonRef = useRef<'cancel' | 'confirm' | null>(null);
  const pendingWithdrawTargetRef = useRef<string | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  const focusDetailHeading = useCallback((): HTMLElement | null => {
    const heading = detailPaneRef.current?.querySelector<HTMLElement>('h2');
    if (!heading) return null;
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    return heading;
  }, []);

  const focusAfterWithdrawRemoval = useCallback(() => {
    const heading = focusDetailHeading();
    if (heading) {
      withdrawFocusAnchorRef.current = heading;
      return;
    }
    const addButton = addButtonRef.current;
    if (isUsableElement(addButton)) {
      addButton.focus({ preventScroll: true });
      withdrawFocusAnchorRef.current = addButton;
      return;
    }
    withdrawFocusAnchorRef.current = null;
  }, [focusDetailHeading]);

  useEffect(() => {
    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && contentRef.current?.contains(target)) {
        lastFocusedInContentRef.current = target;
      }
    };
    document.addEventListener('focusin', handleFocusIn);
    return () => document.removeEventListener('focusin', handleFocusIn);
  }, []);

  useEffect(() => {
    const pending = pendingDetailFocusRef.current;
    if (!pending) return;
    if (pending.kind === 'add') {
      if (!adding || !addNewView) return;
    } else {
      if (adding) return;
      if (selectedDomainNameValue !== pending.domain) return;
    }
    pendingDetailFocusRef.current = null;
    focusDetailHeading();
  }, [focusTick, adding, addNewView, selectedDomainNameValue, focusDetailHeading]);

  useEffect(() => {
    if (!restoreFocusAfterSaveRef.current) return;
    restoreFocusAfterSaveRef.current = false;
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) {
      focusDetailHeading();
    }
  }, [panelRevision, focusDetailHeading]);

  useEffect(() => {
    if (showListOverlay) {
      const active = document.activeElement as HTMLElement | null;
      let candidate: HTMLElement | null = null;
      if (active && contentRef.current?.contains(active)) {
        candidate = active;
      } else if (!active || active === document.body) {
        const last = lastFocusedInContentRef.current;
        if (last && contentRef.current?.contains(last)) candidate = last;
      }
      if (candidate) {
        loadingReturnFocusRef.current = candidate;
        loadingStatusRef.current?.focus({ preventScroll: true });
      }
      return;
    }
    const saved = loadingReturnFocusRef.current;
    if (!saved) return;
    loadingReturnFocusRef.current = null;
    const active = document.activeElement as HTMLElement | null;
    const status = loadingStatusRef.current;
    const stillOnStatus =
      !active
      || active === document.body
      || active === status
      || Boolean(status?.contains(active));
    if (!stillOnStatus) return;
    if (isUsableElement(saved)) {
      saved.focus({ preventScroll: true });
    } else {
      focusDetailHeading();
    }
  }, [showListOverlay, focusDetailHeading]);

  useEffect(() => {
    const target = pendingWithdrawTargetRef.current;
    if (!target) return;
    if (domains.some((domain) => domain.domain === target)) return;
    pendingWithdrawTargetRef.current = null;
    const active = document.activeElement as HTMLElement | null;
    const anchor = withdrawFocusAnchorRef.current;
    const focusMoved = Boolean(active && active !== document.body && active !== anchor);
    if (focusMoved) return;
    focusAfterWithdrawRemoval();
  }, [domains, focusAfterWithdrawRemoval]);

  const handleAddNewChange = (next: boolean) => {
    if (onAddNewChange) onAddNewChange(next);
    else setInternalAdding(next);
  };

  const handleSelectDomain = (name: string) => {
    if (onSelectDomain) onSelectDomain(name);
    else setInternalSelectedDomain(name);
  };

  const handleNavSelect = (name: string) => {
    pendingDetailFocusRef.current = { kind: 'select', domain: name };
    setFocusTick((tick) => tick + 1);
    handleAddNewChange(false);
    handleSelectDomain(name);
  };

  const handleAddNewClick = () => {
    pendingDetailFocusRef.current = { kind: 'add' };
    setFocusTick((tick) => tick + 1);
    handleAddNewChange(true);
  };

  const handleUpdateSettings = async (domain: string, patch: DomainSettingsPatch) => {
    const success = await onUpdateSettings(domain, patch);
    if (success) {
      restoreFocusAfterSaveRef.current = true;
      setPanelRevision((revision) => revision + 1);
    }
    return success;
  };

  const handleRequestWithdraw = (domain: string, trigger: HTMLButtonElement) => {
    withdrawOriginRef.current = trigger;
    withdrawFocusAnchorRef.current = trigger;
    withdrawCloseReasonRef.current = null;
    setWithdrawDomain(domain);
  };

  const handleWithdrawCancel = () => {
    withdrawCloseReasonRef.current = 'cancel';
    setWithdrawDomain(null);
  };

  const handleWithdrawConfirm = () => {
    if (!withdrawDomain) return;
    withdrawCloseReasonRef.current = 'confirm';
    pendingWithdrawTargetRef.current = withdrawDomain;
    onWithdraw(withdrawDomain);
    setWithdrawDomain(null);
  };

  const handleWithdrawCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    const reason = withdrawCloseReasonRef.current;
    withdrawCloseReasonRef.current = null;
    const origin = withdrawOriginRef.current;
    if (reason === 'confirm') {
      const target = pendingWithdrawTargetRef.current;
      if (target && domains.some((domain) => domain.domain === target) && isUsableElement(origin)) {
        origin.focus({ preventScroll: true });
        withdrawFocusAnchorRef.current = origin;
      } else {
        focusAfterWithdrawRemoval();
      }
      return;
    }
    if (isUsableElement(origin)) {
      origin.focus({ preventScroll: true });
      withdrawFocusAnchorRef.current = origin;
    } else {
      focusAfterWithdrawRemoval();
    }
  };

  if (domains.length === 0 && listLoading) {
    return <PortalLoading listOnly />;
  }

  if (domains.length === 0 && !addNewView) {
    return (
      <div className={cn(animateReveal && REVEAL_CLASS)}>
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border px-4 py-10 text-center">
          <IconWorld
            size={32}
            strokeWidth={1.75}
            aria-hidden="true"
            className="text-muted-foreground"
          />
          <p className="m-0 text-sm text-muted-foreground">{t('empty_domains')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn(animateReveal && REVEAL_CLASS)}>
      <div className="relative">
        <div
          ref={contentRef}
          className={portalMasterDetail}
          inert={showListOverlay ? true : undefined}
        >
          <nav aria-label={t('dashboard_tab')} className={portalDomainSidebar}>
            {domains.map((d) => {
              const active = !adding && d.domain === selectedDomain?.domain;
              return (
                <button
                  key={d.domain}
                  type="button"
                  className={portalDomainNavItem}
                  data-active={active || undefined}
                  aria-current={active ? 'true' : undefined}
                  disabled={Boolean(loading)}
                  onClick={() => handleNavSelect(d.domain)}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="inline-flex size-5 shrink-0 items-center justify-center"
                      aria-hidden="true"
                    >
                      <IconWorld size={16} strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
                      {d.domain}
                    </span>
                  </span>
                  {d.appName && (
                    <span className="mt-0.5 block min-w-0 ps-6 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                      {d.appName}
                    </span>
                  )}
                  <span className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className="gap-1.5 border-foreground/15 bg-transparent text-foreground/80"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          d.isPublic ? 'bg-success' : 'bg-muted-foreground',
                        )}
                      />
                      {t(d.isPublic ? 'public' : 'private')}
                    </Badge>
                    <Badge
                      variant={d.boardingUrl ? 'success' : 'secondary'}
                      className={
                        d.boardingUrl
                          ? undefined
                          : 'border-foreground/15 bg-secondary text-foreground/80'
                      }
                    >
                      {t(d.boardingUrl ? 'boarding_enabled_badge' : 'boarding_not_configured_badge')}
                    </Badge>
                  </span>
                </button>
              );
            })}
            {addNewView && (
              <button
                ref={addButtonRef}
                type="button"
                className={portalAddNavItem}
                data-active={adding || undefined}
                aria-current={adding ? 'page' : undefined}
                disabled={Boolean(loading)}
                onClick={handleAddNewClick}
              >
                <IconPlus size={16} strokeWidth={1.75} aria-hidden="true" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{t('new_app_registration')}</span>
              </button>
            )}
          </nav>

          <div ref={detailPaneRef} className={portalDomainDetail}>
            {adding && addNewView ? (
              addNewView
            ) : domains.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border px-4 py-10 text-center">
                <IconWorld
                  size={32}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="text-muted-foreground"
                />
                <p className="m-0 text-sm text-muted-foreground">{t('empty_domains')}</p>
              </div>
            ) : (
              <DomainSettingsPanel
                key={`${selectedDomain.domain}:${panelRevision}`}
                domain={selectedDomain}
                allDomains={domains}
                categories={categories}
                loading={loading}
                onUpdateSettings={handleUpdateSettings}
                onFetchOAuthMetadata={onFetchOAuthMetadata}
                onRequestWithdraw={handleRequestWithdraw}
              />
            )}
          </div>
        </div>

        {showListOverlay && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-md bg-background/70 backdrop-blur-[1px]">
            <div
              ref={loadingStatusRef}
              role="status"
              tabIndex={-1}
              className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm shadow-sm outline-hidden"
            >
              <IconLoader2
                size={18}
                strokeWidth={1.75}
                aria-hidden="true"
                className="animate-spin text-primary motion-reduce:animate-none"
              />
              <span className="sr-only">{t('fetching')}</span>
            </div>
          </div>
        )}
      </div>

      <Dialog
        open={withdrawDomain !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setWithdrawDomain(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="motion-reduce:animate-none"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancelButtonRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={handleWithdrawCloseAutoFocus}
        >
          <DialogHeader>
            <DialogTitle>{t('cancel_verification')}</DialogTitle>
            <DialogDescription>
              {withdrawDomain ? t('withdraw_confirm', { domain: withdrawDomain }) : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              ref={cancelButtonRef}
              type="button"
              variant="outline"
              onClick={handleWithdrawCancel}
            >
              {t('cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={
                Boolean(loading)
                || !domains.some((domain) => domain.domain === withdrawDomain)
              }
              onClick={handleWithdrawConfirm}
            >
              {t('cancel_verification')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
