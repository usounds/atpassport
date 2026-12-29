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
import { hasReservedBoardingParam } from '@/lib/boarding-url';
import { useRef, useState } from 'react';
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
} from '@mantine/core';
import {
  IconPlus,
  IconTrash,
  IconWorld,
} from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { CustomBadge } from '@/components/CustomBadge';
import { NetAtpassportVerifyList } from '@/lexicons/index';
import { categoryPathLabel, getCategorySlugs, normalizeCategorySlugs } from '@/lib/atstore-category-types';
import { MAX_APP_NAME_LENGTH, MAX_DESCRIPTION_LENGTH } from '@/lib/domain-metadata-limits';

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
}

interface DomainListProps {
  domains: NetAtpassportVerifyList.Domain[];
  categories?: string[];
  onWithdraw: (domain: string) => void;
  onUpdateSettings: (domain: string, patch: DomainSettingsPatch) => Promise<boolean>;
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

function stripHttpsPrefix(value: string): string {
  return value.replace(/^https:\/\//i, '');
}

function toHttpsUrl(value: string): string {
  const trimmed = value.trim();
  return trimmed ? `https://${stripHttpsPrefix(trimmed)}` : '';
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
  onRequestWithdraw: (domain: string) => void;
}

function DomainSettingsPanel({
  domain,
  allDomains,
  categories,
  loading,
  onUpdateSettings,
  onRequestWithdraw,
}: DomainSettingsPanelProps) {
  const t = useTranslations('Developers');
  const savedExternal = getExternalAppInfoSources(domain);
  const savedSources = getAppInfoSources(domain);
  const savedManualCategorySlugs = Array.isArray(domain.categorySlugs)
    ? normalizeCategorySlugs(domain.categorySlugs)
    : normalizeCategorySlugs([domain.category]);
  const savedManualAppName = domain.manualAppName ?? (savedExternal.length === 0 ? (domain.appName ?? '') : '');
  const savedOauthClientId = stripHttpsPrefix(domain.oauthClientId ?? '');
  const savedBoardingUrl = stripHttpsPrefix(domain.boardingUrl ?? '');

  const [checkingSource, setCheckingSource] = useState(false);
  const [externalEnabled, setExternalEnabled] = useState(savedExternal.length > 0);
  const [selectedSources, setSelectedSources] = useState<ExternalAppInfoSource[]>(savedExternal);
  const [atstoreHasOAuth, setAtstoreHasOAuth] = useState(Boolean(domain.atstoreOAuthManaged));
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
  const boardingUrlRef = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setExternalEnabled(savedExternal.length > 0);
    setSelectedSources(savedExternal);
    setAtstoreHasOAuth(Boolean(domain.atstoreOAuthManaged));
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

  const isOauthManaged = oauthClientId.trim() !== '';
  const hasManualOAuth = isOauthManaged || Boolean(domain.oauthClientId);
  const currentSources: AppInfoSource[] =
    externalEnabled ? normalizeAppInfoSources(selectedSources) : ['manual'];
  const isAtStoreSelected = isPublic && externalEnabled && selectedSources.includes('atstore');
  const showManualDirectoryFields = isPublic && !externalEnabled;
  const showOAuthSection = !(isAtStoreSelected && atstoreHasOAuth && !hasManualOAuth);

  const buildPatch = (): DomainSettingsPatch => {
    const patch: DomainSettingsPatch = {};

    if (isPublic && !sameAppInfoSources(currentSources, savedSources)) patch.appInfoSources = currentSources;
    if (isPublic !== !!domain.isPublic) patch.isPublic = isPublic;

    const nextOauthClientId = toChangedNullableUpdate(toHttpsUrl(oauthClientId), domain.oauthClientId);
    if (nextOauthClientId !== undefined) patch.oauthClientId = nextOauthClientId;

    const nextAppName = toChangedNullableUpdate(appName, savedManualAppName);
    if (nextAppName !== undefined) patch.appName = nextAppName;

    const nextDescription = toChangedNullableUpdate(description, domain.description);
    if (nextDescription !== undefined) patch.description = nextDescription;

    if (JSON.stringify(categorySlugs) !== JSON.stringify(savedManualCategorySlugs)) {
      patch.categorySlugs = categorySlugs;
    }

    if (!boardingEnabled) {
      if (domain.boardingUrl) {
        patch.boardingUrl = null;
      }
    } else {
      const nextBoardingUrl = toChangedNullableUpdate(toHttpsUrl(boardingUrl), domain.boardingUrl);
      if (nextBoardingUrl !== undefined) patch.boardingUrl = nextBoardingUrl;
    }

    if (!isOauthManaged) {
      const nextPrivacyPolicyUrl = toChangedNullableUpdate(privacyPolicyUrl, domain.privacyPolicyUrl);
      if (nextPrivacyPolicyUrl !== undefined) patch.privacyPolicyUrl = nextPrivacyPolicyUrl;

      const nextTermsOfServiceUrl = toChangedNullableUpdate(termsOfServiceUrl, domain.termsOfServiceUrl);
      if (nextTermsOfServiceUrl !== undefined) patch.termsOfServiceUrl = nextTermsOfServiceUrl;
    }

    return patch;
  };

  const pendingPatch = buildPatch();
  const hasChanges =
    Object.keys(pendingPatch).length > 0 ||
    (isPublic && externalEnabled && selectedSources.length === 0) ||
    (boardingEnabled && !domain.boardingUrl);

  const saveSettings = async () => {
    if (isPublic && externalEnabled && selectedSources.length === 0) {
      setSourceValidationError(t('app_info_source_required'));
      return;
    }

    const trimmedBoardingInput = boardingUrl.trim();
    const fullBoardingUrl = toHttpsUrl(boardingUrl);
    const patch = buildPatch();

    if (boardingEnabled) {
      let validBoardingUrl = false;
      try {
        if (trimmedBoardingInput !== '' && !/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmedBoardingInput)) {
          const url = new URL(fullBoardingUrl);
          const lowerDomain = domain.domain.toLowerCase();
          const hostname = url.hostname.toLowerCase();
          validBoardingUrl = fullBoardingUrl.length <= 2048 && url.protocol === 'https:' &&
            !hasReservedBoardingParam(url) && !url.username && !url.password && !fullBoardingUrl.includes('#') &&
            (hostname === lowerDomain || (domain.method === 'oauth' && hostname.endsWith(`.${lowerDomain}`)));
        }
      } catch {
        // Empty and malformed URLs are handled by the field error below.
      }
      if (!validBoardingUrl) {
        setBoardingUrlError(t(trimmedBoardingInput ? 'invalid_boarding_url' : 'boarding_url_required'));
        boardingUrlRef.current?.focus();
        return;
      }
    }

    if (Object.keys(patch).length === 0) return;
    await onUpdateSettings(domain.domain, patch);
  };

  const httpsPrefixProps = {
    leftSection: (
      <Text size="sm" c="dimmed" style={{ userSelect: 'none' }}>
        https://
      </Text>
    ),
    leftSectionWidth: 64,
    leftSectionPointerEvents: 'none' as const,
    leftSectionProps: { style: { justifyContent: 'flex-start', paddingLeft: 12 } },
    type: 'text' as const,
    inputMode: 'url' as const,
    autoCapitalize: 'none',
    autoCorrect: 'off',
    spellCheck: false,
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
            checked={isPublic}
            disabled={loading}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              setIsPublic(checked);
              if (!checked) setSourceValidationError(null);
            }}
          />
          {isPublic && (
            <AppInfoSourceSelector
              key={domain.domain}
              domain={domain.domain}
              method={domain.method === 'file' ? 'file' : 'oauth'}
              externalEnabled={externalEnabled}
              selectedSources={selectedSources}
              disabled={loading}
              validationError={sourceValidationError}
              onExternalEnabledChange={(enabled) => {
                setExternalEnabled(enabled);
                setSourceValidationError(null);
              }}
              onSelectedSourcesChange={(sources) => {
                setSelectedSources(sources);
                if (sources.length > 0) setSourceValidationError(null);
              }}
              onAtStoreOAuthAvailability={setAtstoreHasOAuth}
              onChecking={setCheckingSource}
            />
          )}
          {showManualDirectoryFields && (
            <TextInput
              label={t('app_name_label')}
              description={`${appName.length} / ${MAX_APP_NAME_LENGTH}`}
              placeholder={t('app_name_placeholder')}
              value={appName}
              disabled={loading}
              onChange={(event) => setAppName(event.currentTarget.value.slice(0, MAX_APP_NAME_LENGTH))}
              maxLength={MAX_APP_NAME_LENGTH}
            />
          )}
          {showManualDirectoryFields && (
            <Textarea
              label={t('description_label')}
              description={`${description.length} / ${MAX_DESCRIPTION_LENGTH}`}
              placeholder={t('description_placeholder')}
              value={description}
              disabled={loading}
              onChange={(event) => setDescription(event.currentTarget.value.slice(0, MAX_DESCRIPTION_LENGTH))}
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
              value={normalizeCategorySlugs(categorySlugs)}
              onChange={(value) => setCategorySlugs(normalizeCategorySlugs(value))}
              data={normalizeCategorySlugs([...normalizeCategorySlugs(categories), ...allDomains.flatMap(getCategorySlugs), ...normalizeCategorySlugs(categorySlugs)]).sort().map((value) => ({
                value,
                label: categoryPathLabel(value),
              }))}
            />
          )}
        </SettingsSection>

        {showOAuthSection && (
          <SettingsSection title={t('oauth_metadata_section')}>
            <Group align="flex-end" gap="xs" wrap="nowrap">
              <TextInput
                {...httpsPrefixProps}
                style={{ flex: 1 }}
                label={t('oauth_client_id_label')}
                description={t('oauth_client_id_description')}
                placeholder="example.com/client-metadata.json"
                value={oauthClientId}
                disabled={loading}
                onChange={(event) => setOauthClientId(stripHttpsPrefix(event.currentTarget.value))}
              />
              {oauthClientId && (
                <Button variant="subtle" color="gray" size="sm" disabled={loading} onClick={() => setOauthClientId('')}>
                  {t('clear')}
                </Button>
              )}
            </Group>
            {!isOauthManaged && (
              <Stack gap="sm">
                <TextInput
                  label={t('privacy_policy_url')}
                  description={t('policy_url_description')}
                  placeholder="https://example.com/legal/privacy"
                  value={privacyPolicyUrl}
                  disabled={loading}
                  onChange={(event) => setPrivacyPolicyUrl(event.currentTarget.value)}
                  type="url"
                />
                <TextInput
                  label={t('terms_of_service_url')}
                  description={t('policy_url_description')}
                  placeholder="https://example.com/legal/terms"
                  value={termsOfServiceUrl}
                  disabled={loading}
                  onChange={(event) => setTermsOfServiceUrl(event.currentTarget.value)}
                  type="url"
                />
              </Stack>
            )}
          </SettingsSection>
        )}

        <SettingsSection title={t('boarding_section')}>
          <Switch
            role="switch"
            label={t('boarding_enable_toggle')}
            checked={boardingEnabled}
            disabled={loading}
            onChange={(event) => {
              setBoardingEnabled(event.currentTarget.checked);
              setBoardingUrlError(null);
            }}
          />

          {boardingEnabled && (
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
              value={boardingUrl}
              onChange={(event) => { setBoardingUrl(stripHttpsPrefix(event.currentTarget.value)); setBoardingUrlError(null); }}
            />
          )}
        </SettingsSection>
      </Stack>

      <div className={styles.detailFooter}>
        <Button variant="default" onClick={resetForm} disabled={!hasChanges || loading}>
          {t('cancel')}
        </Button>
        <Button onClick={() => void saveSettings()} loading={loading} disabled={!hasChanges || checkingSource}>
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

  if (domains.length === 0 && listLoading) {
    return (
      <Center py="xl">
        <Stack align="center" gap="md">
          <Loader size="sm" type="dots" color="blue" />
          <Text size="xs" c="dimmed">{t('fetching')}</Text>
        </Stack>
      </Center>
    );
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
            key={`${selectedDomain.domain}:${selectedDomain.verifiedAt}`}
            domain={selectedDomain}
            allDomains={domains}
            categories={categories}
            loading={loading}
            onUpdateSettings={onUpdateSettings}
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
