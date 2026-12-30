import { PortalLoading } from './PortalLoading';
import { AppInfoSourceSelector } from './AppInfoSourceSelector';
import {
  getAppInfoSources,
  getExternalAppInfoSources,
  normalizeAppInfoSources,
  sameAppInfoSources,
  type AppInfoSource,
  type ExternalAppInfoSource,
} from '@/lib/app-info-source';
import styles from './Portal.module.css';
import { isValidBoardingInput, stripHttpsPrefix, toHttpsUrl } from '@/lib/boarding-url';
import { useEffect, useRef, useState } from 'react';
import {
  Title,
  Switch,
  Group,
  Text,
  Stack,
  Center,
  Loader,
  Box,
  LoadingOverlay,
  Modal,
  TextInput,
  Textarea,
  MultiSelect,
  Button,
  Skeleton,
} from '@mantine/core';
import {
  IconPlus,
  IconRefresh,
  IconShieldCheck,
  IconTrash,
  IconWorld,
} from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import { CustomBadge } from '@/components/CustomBadge';
import { NetAtpassportVerifyList } from '@/lexicons/index';
import { categoryPathLabel, getCategorySlugs, normalizeCategorySlugs } from '@/lib/atstore-category-types';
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
  category?: string | null;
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

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={styles.settingsSection}>
      <Title order={3} size="sm" fw={700}>{title}</Title>
      {children}
    </section>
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
  onRequestWithdraw: (domain: string) => void;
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
  const savedExternal = getExternalAppInfoSources(domain);
  const savedSources = getAppInfoSources(domain);
  const savedManualCategorySlugs = Array.isArray(domain.categorySlugs)
    ? normalizeCategorySlugs(domain.categorySlugs)
    : normalizeCategorySlugs([domain.category]);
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

  const httpsPrefixProps = {
    leftSection: 'https://',
    leftSectionWidth: 72,
    leftSectionPointerEvents: 'none' as const,
    classNames: { section: styles.httpsPrefix, input: styles.httpsInput },
    type: 'text' as const,
    inputMode: 'url' as const,
    autoCapitalize: 'none',
    autoCorrect: 'off',
    spellCheck: false,
  };
  const readOnlyHttpsPrefixProps = {
    ...httpsPrefixProps,
    classNames: {
      section: styles.httpsPrefix,
      input: `${styles.httpsInput} ${styles.readonlyInput}`,
    },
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
    <div className={styles.domainDetail}>
      <div className={styles.detailHeader}>
        <Group gap="xs" wrap="wrap" style={{ minWidth: 0 }}>
          <Title order={2} size="h3" style={{ overflowWrap: 'anywhere' }}>{domain.domain}</Title>
          {domain.appName && <Text size="sm" c="dimmed">{domain.appName}</Text>}
        </Group>
        <Button
          variant="subtle"
          color="gray"
          size="compact-xs"
          leftSection={<IconTrash size={14} />}
          aria-label={`${t('cancel_verification')} · ${domain.domain}`}
          disabled={loading}
          onClick={() => onRequestWithdraw(domain.domain)}
        >
          {t('cancel_verification')}
        </Button>
      </div>

      <Stack gap={0}>
        <SettingsSection title={t('directory_listing_section')}>
          <Switch
            role="switch"
            label={t('list_in_directory')}
            checked={effectiveIsPublic}
            disabled={loading}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              markDirty('isPublic');
              setIsPublic(checked);
              if (!checked) setSourceValidationError(null);
            }}
          />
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
            <TextInput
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
            <Textarea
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
              autosize
              minRows={3}
              maxRows={8}
            />
          )}
          {showManualDirectoryFields && (
            <MultiSelect
              label={t('category_label')}
              placeholder={t('category_placeholder')}
              clearable
              searchable
              disabled={loading}
              maxValues={20}
              value={normalizeCategorySlugs(effectiveCategorySlugs)}
              onChange={(value) => {
                markDirty('categorySlugs');
                setCategorySlugs(normalizeCategorySlugs(value));
              }}
              data={normalizeCategorySlugs([...normalizeCategorySlugs(categories), ...allDomains.flatMap(getCategorySlugs), ...normalizeCategorySlugs(effectiveCategorySlugs)]).sort((a, b) => a.localeCompare(b)).map((value) => ({
                value,
                label: categoryPathLabel(value),
              }))}
            />
          )}
        </SettingsSection>

        <SettingsSection title={t('oauth_metadata_section')}>
          {atStoreOAuthLoading ? (
            <div className={styles.oauthLoading} role="status" aria-live="polite" aria-busy="true">
              <div className={styles.oauthManagedBanner}>
                <Skeleton height={18} width={18} circle animate={false} className={styles.skeleton} />
                <Stack gap={4} style={{ flex: 1 }}>
                  <Text size="sm" fw={600}>{t('oauth_metadata_loading')}</Text>
                  <Skeleton height={11} width="48%" radius="sm" animate={false} className={styles.skeleton} />
                </Stack>
              </div>
              <div className={styles.oauthSkeletonFields} aria-hidden="true">
                {[0, 1, 2].map((index) => (
                  <div key={index} className={styles.oauthSkeletonField}>
                    <Skeleton height={10} width={index === 0 ? 132 : 112} radius="sm" animate={false} className={styles.skeleton} />
                    <Skeleton height={36} radius="sm" animate={false} className={styles.skeleton} />
                  </div>
                ))}
              </div>
            </div>
          ) : useAtStoreOAuthView ? (
            <>
              <div className={styles.oauthManagedBanner}>
                <IconShieldCheck size={18} aria-hidden />
                <Stack gap={2}>
                  <Text size="sm" fw={600}>{t('oauth_managed_by_atstore')}</Text>
                  <Text size="xs" c="dimmed">{t('oauth_synced_preview')}</Text>
                </Stack>
              </div>
              <Stack gap="sm">
                <TextInput
                  {...readOnlyHttpsPrefixProps}
                  label={t('oauth_client_id_label')}
                  value={atStoreClientId}
                  placeholder="—"
                  readOnly
                  disabled={loading}
                />
                {atStorePrivacySynced ? (
                  <TextInput
                    label={t('privacy_policy_url')}
                    description={t('oauth_synced_from_atstore')}
                    value={atStoreSyncedPrivacyPolicyUrl}
                    placeholder="—"
                    readOnly
                    disabled={loading}
                    classNames={{ input: styles.readonlyInput }}
                  />
                ) : (
                  <TextInput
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
                  <TextInput
                    label={t('terms_of_service_url')}
                    description={t('oauth_synced_from_atstore')}
                    value={atStoreSyncedTermsOfServiceUrl}
                    placeholder="—"
                    readOnly
                    disabled={loading}
                    classNames={{ input: styles.readonlyInput }}
                  />
                ) : (
                  <TextInput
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
              </Stack>
              {atStoreOAuthSyncedAt && (
                <Text size="xs" c="dimmed">
                  {t('oauth_synced_at')}: {formatSyncedAt(atStoreOAuthSyncedAt, locale)}
                </Text>
              )}
            </>
          ) : (
            <>
              <Group align="flex-end" gap="xs" wrap="wrap" aria-busy={oauthFetchingActive || undefined}>
                <TextInput
                  {...httpsPrefixProps}
                  style={{ flex: '1 1 220px', minWidth: 0 }}
                  label={t('oauth_client_id_label')}
                  description={t('oauth_client_id_description')}
                  placeholder="example.com/client-metadata.json"
                  value={oauthClientInputValue}
                  disabled={loading}
                  error={activeOauthFetchError ?? undefined}
                  onChange={(event) => handleOAuthClientChange(event.currentTarget.value)}
                />
                <Button
                  variant="default"
                  leftSection={<IconRefresh size={15} aria-hidden />}
                  loading={oauthFetchingActive}
                  disabled={loading || oauthFetchingActive || !oauthClientInputValue.trim() || !onFetchOAuthMetadata}
                  onClick={() => void fetchOAuthMetadata()}
                  className={styles.oauthFetchButton}
                >
                  {t('oauth_fetch')}
                </Button>
              </Group>
              {oauthClientInputValue && (
                <Button
                  variant="subtle"
                  color="gray"
                  size="compact-xs"
                  disabled={loading || oauthFetchingActive}
                  onClick={clearOAuthClientId}
                  className={styles.oauthClearButton}
                >
                  {t('clear')}
                </Button>
              )}
              {activeOauthMetadata && (
                <div className={styles.oauthPreview} aria-live="polite">
                  <Group justify="space-between" gap="xs" wrap="wrap">
                    <Text size="xs" fw={700}>{t('oauth_fetch_result')}</Text>
                    <CustomBadge variant="light" color={metadataPoliciesReady ? 'teal' : 'orange'}>
                      {t(metadataPoliciesReady ? 'oauth_policies_ready' : 'oauth_policies_missing')}
                    </CustomBadge>
                  </Group>
                  <dl className={styles.oauthPreviewList}>
                    <div>
                      <dt>{t('app_name_label')}</dt>
                      <dd>{activeOauthMetadata.appName || '—'}</dd>
                    </div>
                    <div>
                      <dt>{t('terms_of_service_url')}</dt>
                      <dd className={styles.oauthPreviewUrl}>
                        <bdi dir="ltr">{activeOauthMetadata.termsOfServiceUrl || '—'}</bdi>
                      </dd>
                    </div>
                    <div>
                      <dt>{t('privacy_policy_url')}</dt>
                      <dd className={styles.oauthPreviewUrl}>
                        <bdi dir="ltr">{activeOauthMetadata.privacyPolicyUrl || '—'}</bdi>
                      </dd>
                    </div>
                  </dl>
                  <Text size="xs" c="dimmed">
                    {metadataPoliciesReady ? t('policy_managed_by_oauth') : t('oauth_policy_fallback_hint')}
                  </Text>
                </div>
              )}
              {!activeOauthMetadata && isOauthManaged && (
                <Text size="xs" c="dimmed">{t('oauth_policy_fallback_hint')}</Text>
              )}
              <Stack gap="sm">
                {metadataPrivacyReadOnly ? (
                  <TextInput
                    label={t('privacy_policy_url')}
                    description={t('oauth_synced_from_metadata')}
                    value={metadataPrivacyPolicyUrl}
                    placeholder="—"
                    readOnly
                    disabled={loading}
                    classNames={{ input: styles.readonlyInput }}
                  />
                ) : (
                  <TextInput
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
                  <TextInput
                    label={t('terms_of_service_url')}
                    description={t('oauth_synced_from_metadata')}
                    value={metadataTermsOfServiceUrl}
                    placeholder="—"
                    readOnly
                    disabled={loading}
                    classNames={{ input: styles.readonlyInput }}
                  />
                ) : (
                  <TextInput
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
              </Stack>
            </>
          )}
          {policyError && (
            <Text id="policy-required-error" role="alert" size="xs" c="red" className={styles.policyError}>
              {policyError}
            </Text>
          )}
        </SettingsSection>

        <SettingsSection title={t('boarding_section')}>
          <Switch
            role="switch"
            label={t('boarding_enable_toggle')}
            checked={effectiveBoardingEnabled}
            disabled={loading}
            onChange={(event) => {
              markDirty('boardingEnabled');
              setBoardingEnabled(event.currentTarget.checked);
              setBoardingUrlError(null);
              setPolicyError(null);
            }}
          />

          {effectiveBoardingEnabled && (
            <TextInput
              {...httpsPrefixProps}
              label={t('boarding_url_label')}
              aria-label={t('boarding_url_label')}
              description={t('boarding_url_description')}
              placeholder="example.com/callback"
              ref={boardingUrlRef}
              disabled={loading}
              required
              error={boardingUrlError}
              value={effectiveBoardingUrl}
              onChange={(event) => {
                markDirty('boardingUrl');
                setBoardingUrl(stripHttpsPrefix(event.currentTarget.value));
                setBoardingUrlError(null);
              }}
            />
          )}
        </SettingsSection>
      </Stack>

      <div className={styles.detailFooter}>
        <Button variant="default" onClick={resetForm} disabled={!hasChanges || loading}>
          {t('cancel')}
        </Button>
        <Button
          onClick={() => void saveSettings()}
          loading={loading}
          disabled={!hasChanges || checkingSource || oauthFetchingActive || atStoreOAuthLoading}
        >
          {t('save')}
        </Button>
      </div>
    </div>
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

  const adding = isAdding ?? internalAdding;
  const activeDomainName = selectedDomainName !== undefined ? selectedDomainName : internalSelectedDomain;

  const handleAddNewChange = (next: boolean) => {
    if (onAddNewChange) onAddNewChange(next);
    else setInternalAdding(next);
  };

  const handleSelectDomain = (name: string) => {
    if (onSelectDomain) onSelectDomain(name);
    else setInternalSelectedDomain(name);
  };

  const handleUpdateSettings = async (domain: string, patch: DomainSettingsPatch) => {
    const success = await onUpdateSettings(domain, patch);
    if (success) setPanelRevision((revision) => revision + 1);
    return success;
  };

  if (domains.length === 0 && listLoading) {
    return <PortalLoading listOnly />;
  }

  if (domains.length === 0 && !addNewView) {
    return (
      <Center py="xl" className={animateReveal ? styles.listReveal : undefined}>
        <Stack align="center" gap="xs">
          <IconWorld size={32} />
          <Text size="sm">{t('empty_domains')}</Text>
        </Stack>
      </Center>
    );
  }

  const selectedDomain = domains.find((d) => d.domain === activeDomainName) ?? domains[0];

  return (
    <Box className={animateReveal ? styles.listReveal : undefined} style={{ position: 'relative' }}>
      <LoadingOverlay
        visible={!!listLoading && domains.length > 0}
        overlayProps={{ radius: 'sm', blur: 1 }}
        loaderProps={{ color: 'blue', type: 'dots', size: 'sm' }}
        zIndex={10}
      />
      <div className={styles.masterDetail}>
        <nav aria-label={t('dashboard_tab')} className={styles.domainSidebar}>
          {domains.map((d) => {
            const active = !adding && d.domain === selectedDomain?.domain;
            return (
              <button
                key={d.domain}
                type="button"
                className={styles.domainNavItem}
                data-active={active || undefined}
                aria-current={active ? 'true' : undefined}
                disabled={Boolean(loading)}
                onClick={() => {
                  handleAddNewChange(false);
                  handleSelectDomain(d.domain);
                }}
              >
                <Group gap={8} wrap="nowrap">
                  <span className={styles.domainIcon} aria-hidden>
                    <IconWorld size={16} />
                  </span>
                  <Text fw={600} size="sm" truncate style={{ flex: 1, minWidth: 0 }}>
                    {d.domain}
                  </Text>
                </Group>
                {d.appName && (
                  <Text size="xs" c="dimmed" truncate mt={2} pl={24}>
                    {d.appName}
                  </Text>
                )}
                <Group gap={6} mt={8} wrap="wrap">
                  <CustomBadge variant="dot" color={d.isPublic ? 'teal' : 'gray'}>
                    {t(d.isPublic ? 'public' : 'private')}
                  </CustomBadge>
                  <CustomBadge variant="light" color={d.boardingUrl ? 'teal' : 'gray'}>
                    {t(d.boardingUrl ? 'boarding_enabled_badge' : 'boarding_not_configured_badge')}
                  </CustomBadge>
                </Group>
              </button>
            );
          })}
          {addNewView && (
            <button
              type="button"
              className={styles.addNavItem}
              data-active={adding || undefined}
              aria-current={adding ? 'page' : undefined}
              disabled={Boolean(loading)}
              onClick={() => handleAddNewChange(true)}
            >
              <IconPlus size={16} aria-hidden />
              <span>{t('new_app_registration')}</span>
            </button>
          )}
        </nav>

        {adding && addNewView ? (
          <div className={`${styles.domainDetail} ${styles.stepperArea}`}>{addNewView}</div>
        ) : domains.length === 0 ? (
          <Center py="xl">
            {listLoading ? (
              <Stack align="center" gap="md">
                <Loader size="sm" variant="bars" color="blue" />
                <Text size="xs" c="dimmed">{t('fetching')}</Text>
              </Stack>
            ) : (
              <Stack align="center" gap="xs">
                <IconWorld size={32} />
                <Text size="sm">{t('empty_domains')}</Text>
              </Stack>
            )}
          </Center>
        ) : (
          <DomainSettingsPanel
            key={`${selectedDomain.domain}:${panelRevision}`}
            domain={selectedDomain}
            allDomains={domains}
            categories={categories}
            loading={loading}
            onUpdateSettings={handleUpdateSettings}
            onFetchOAuthMetadata={onFetchOAuthMetadata}
            onRequestWithdraw={setWithdrawDomain}
          />
        )}
      </div>

      <Modal opened={withdrawDomain !== null} onClose={() => setWithdrawDomain(null)}
        title={t('cancel_verification')} centered>
        <Stack>
          {withdrawDomain && <Text>{t('withdraw_confirm', { domain: withdrawDomain })}</Text>}
          <Group justify="flex-end">
            <Button variant="default" data-autofocus onClick={() => setWithdrawDomain(null)}>{t('cancel')}</Button>
            <Button color="red" disabled={loading || !domains.some(d => d.domain === withdrawDomain)} onClick={() => {
              if (withdrawDomain) onWithdraw(withdrawDomain);
              setWithdrawDomain(null);
            }}>{t('cancel_verification')}</Button>
          </Group>
        </Stack>
      </Modal>
    </Box>
  );
}
