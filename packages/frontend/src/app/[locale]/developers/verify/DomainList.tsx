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
import { useRef, useState } from 'react';
import {
  Title,
  Switch,
  ActionIcon,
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
  Select,
  MultiSelect,
  Button,
  Divider,
  Paper,
} from '@mantine/core';
import {
  IconCheck,
  IconCircleDashed,
  IconArrowRight,
  IconTrash,
  IconWorld,
  IconSettings,
} from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { CustomBadge } from '@/components/CustomBadge';
import { NetAtpassportVerifyList } from '@/lexicons/index';
import { categoryPathLabel, getCategorySlugs, normalizeCategorySlugs } from '@/lib/atstore-category-types';

export interface DomainSettingsPatch {
  appInfoSources?: AppInfoSource[];
  isPublic?: boolean;
  privacyPolicyUrl?: string | null;
  termsOfServiceUrl?: string | null;
  oauthClientId?: string | null;
  description?: string | null;
  category?: string | null;
  categorySlugs?: string[] | null;
  boardingUrl?: string | null;
  boardingMode?: string | null;
  syncMetadata?: boolean;
}

interface DomainListProps {
  domains: NetAtpassportVerifyList.Domain[];
  categories?: string[];
  onWithdraw: (domain: string) => void;
  onUpdateSettings: (domain: string, patch: DomainSettingsPatch) => Promise<boolean>;
  loading?: boolean;
  listLoading?: boolean;
}

const MAX_DESCRIPTION_LENGTH = 160;

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Stack component="section" aria-label={title} gap="sm">
      <Group gap="sm" wrap="nowrap">
        <Title order={3} size="sm" fw={600}>{title}</Title>
        <Divider style={{ flex: 1 }} />
      </Group>
      {children}
    </Stack>
  );
}

export function DomainList({ domains, categories = [], onWithdraw, onUpdateSettings, loading, listLoading }: DomainListProps) {
  const t = useTranslations('Developers');
  const [editingDomain, setEditingDomain] = useState<NetAtpassportVerifyList.Domain | null>(null);
  const [publishDomain, setPublishDomain] = useState<string | null>(null);
  const [checkingSource, setCheckingSource] = useState(false);
  const [externalEnabled, setExternalEnabled] = useState(false);
  const [selectedSources, setSelectedSources] = useState<ExternalAppInfoSource[]>([]);
  const [sourceValidationError, setSourceValidationError] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(false);
  const [disableGate, setDisableGate] = useState(false);
  const [withdrawDomain, setWithdrawDomain] = useState<string | null>(null);
  const [descriptionManaged, setDescriptionManaged] = useState(false);
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState('');
  const [termsOfServiceUrl, setTermsOfServiceUrl] = useState('');
  const [oauthClientId, setOauthClientId] = useState('');
  const [manual, setManual] = useState(false);
  const [description, setDescription] = useState('');
  const [categorySlugs, setCategorySlugs] = useState<string[]>([]);
  const [atstoreCategoriesManaged, setAtstoreCategoriesManaged] = useState(false);
  const [boardingUrl, setBoardingUrl] = useState('');
  const [boardingUrlError, setBoardingUrlError] = useState<string | null>(null);
  const boardingUrlRef = useRef<HTMLInputElement>(null);
  const [boardingMode, setBoardingMode] = useState<string>('postmessage');

  const openSettingsModal = (domain: NetAtpassportVerifyList.Domain) => {
    setEditingDomain(domain);
    setIsPublic(!!domain.isPublic);
    const existingExternal = getExternalAppInfoSources(domain);
    setExternalEnabled(existingExternal.length > 0);
    setSelectedSources(existingExternal);
    setSourceValidationError(null);
    setDisableGate(false);
    setDescriptionManaged(!!domain.atstoreDescriptionManaged);
    setPrivacyPolicyUrl(domain.privacyPolicyUrl ?? '');
    setTermsOfServiceUrl(domain.termsOfServiceUrl ?? '');
    setOauthClientId(domain.oauthClientId ?? '');
    setManual(!domain.oauthClientId);
    setDescription(domain.description ?? '');
    setCategorySlugs(getCategorySlugs(domain));
    setAtstoreCategoriesManaged(normalizeCategorySlugs(domain.atstoreCategorySlugs).length > 0);
    setBoardingUrl(domain.boardingUrl ?? '');
    setBoardingUrlError(null);
    setBoardingMode(domain.boardingMode ?? 'postmessage');
  };

  const toChangedNullableUpdate = (nextVal: string, prevVal?: string): string | null | undefined => {
    const next = nextVal.trim();
    const prev = (prevVal ?? '').trim();
    if (next === prev) return undefined;
    return next === '' ? null : next;
  };

  const saveSettings = async () => {
    if (!editingDomain) return;
    const trimmedOauthClientId = oauthClientId.trim();
    const isOauthManaged = trimmedOauthClientId !== '';
    const trimmedBoardingUrl = boardingUrl.trim();

    if (isPublic && externalEnabled && selectedSources.length === 0) {
      setSourceValidationError(t('app_info_source_required'));
      return;
    }

    const patch: DomainSettingsPatch = {};
    const prevSources = getAppInfoSources(editingDomain);
    const nextSources: AppInfoSource[] =
      isPublic && externalEnabled ? normalizeAppInfoSources(selectedSources) : ['manual'];
    if (!sameAppInfoSources(nextSources, prevSources)) patch.appInfoSources = nextSources;
    if (isPublic !== !!editingDomain.isPublic) patch.isPublic = isPublic;

    const nextOauthClientId = toChangedNullableUpdate(oauthClientId, editingDomain.oauthClientId);
    if (nextOauthClientId !== undefined) patch.oauthClientId = nextOauthClientId;

    const nextDescription = toChangedNullableUpdate(description, editingDomain.description);
    if (nextDescription !== undefined) patch.description = nextDescription;

    const prevSlugs = getCategorySlugs(editingDomain);
    const isExternalSource = isPublic && externalEnabled && selectedSources.length > 0;
    const sourcesUnchanged = sameAppInfoSources(nextSources, prevSources);
    if ((!isExternalSource || (sourcesUnchanged && !atstoreCategoriesManaged)) && JSON.stringify(categorySlugs) !== JSON.stringify(prevSlugs)) patch.categorySlugs = categorySlugs;

    const nextBoardingUrl = toChangedNullableUpdate(boardingUrl, editingDomain.boardingUrl);
    if (nextBoardingUrl !== undefined) patch.boardingUrl = nextBoardingUrl;

    const prevMode = editingDomain.boardingUrl ? (editingDomain.boardingMode ?? 'postmessage') : null;
    if (disableGate) {
      patch.boardingUrl = null;
      patch.boardingMode = null;
    } else if (trimmedBoardingUrl && boardingMode !== prevMode) {
      patch.boardingMode = boardingMode;
    }

    if (!isOauthManaged) {
      const nextPrivacyPolicyUrl = toChangedNullableUpdate(privacyPolicyUrl, editingDomain.privacyPolicyUrl);
      if (nextPrivacyPolicyUrl !== undefined) patch.privacyPolicyUrl = nextPrivacyPolicyUrl;

      const nextTermsOfServiceUrl = toChangedNullableUpdate(termsOfServiceUrl, editingDomain.termsOfServiceUrl);
      if (nextTermsOfServiceUrl !== undefined) patch.termsOfServiceUrl = nextTermsOfServiceUrl;
    }

    const independentSettings = patch.boardingUrl === undefined
      && !editingDomain.boardingUrl && (patch.isPublic !== undefined || patch.appInfoSources !== undefined)
      && boardingMode === (editingDomain.boardingMode ?? 'postmessage');
    if (!disableGate && !independentSettings) {
      let validBoardingUrl = false;
      try {
        const url = new URL(trimmedBoardingUrl);
        const domain = editingDomain.domain.toLowerCase();
        const hostname = url.hostname.toLowerCase();
        validBoardingUrl = trimmedBoardingUrl.length <= 2048 && url.protocol === 'https:' &&
          !url.username && !url.password && !trimmedBoardingUrl.includes('#') &&
          (hostname === domain || (editingDomain.method === 'oauth' && hostname.endsWith(`.${domain}`)));
      } catch {
        // Empty and malformed URLs are handled by the field error below.
      }
      if (!validBoardingUrl) {
        setBoardingUrlError(t(trimmedBoardingUrl ? 'invalid_boarding_url' : 'boarding_url_required'));
        boardingUrlRef.current?.focus();
        return;
      }
    }

    const hasChanges = Object.keys(patch).length > 0;
    if (!hasChanges) {
      setEditingDomain(null);
      return;
    }

    const saved = await onUpdateSettings(editingDomain.domain, patch);
    if (saved) setEditingDomain(null);
  };

  if (domains.length === 0) {
    return (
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
    );
  }

  const isOauthManaged = oauthClientId.trim() !== '';
  const savedSources = editingDomain ? getAppInfoSources(editingDomain) : (['manual'] as AppInfoSource[]);
  const savedExternal = editingDomain ? getExternalAppInfoSources(editingDomain) : ([] as ExternalAppInfoSource[]);
  const savedHasAtStore = savedExternal.includes('atstore');
  const currentSources: AppInfoSource[] =
    isPublic && externalEnabled ? normalizeAppInfoSources(selectedSources) : ['manual'];
  const isExternalSelected = isPublic && externalEnabled && selectedSources.length > 0;
  const hasAtStoreSelected = isPublic && externalEnabled && selectedSources.includes('atstore');
  const sourcesUnchanged = sameAppInfoSources(currentSources, savedSources);
  return (
    <Box style={{ position: 'relative' }}>
      <LoadingOverlay
        visible={!!listLoading}
        overlayProps={{ radius: 'sm', blur: 1 }}
        loaderProps={{ color: 'blue', variant: 'bars', size: 'sm' }}
        zIndex={10}
      />
      <Stack gap="sm">
        {domains.map((d) => {
          const complete = d.boardingUrl && d.isPublic;
          return (
            <Paper key={d.domain} withBorder radius="md" p="md">
              <div className={styles.domainHeader}>
                <div className={styles.domainIdentity}>
                  <span className={styles.domainIcon} aria-hidden>
                    <IconWorld size={18} />
                  </span>
                  <Group gap="xs" style={{ minWidth: 0 }}>
                    <Text fw={600} size="sm" style={{ overflowWrap: 'anywhere' }}>{d.domain}</Text>
                    {d.appName && <Text size="xs" c="dimmed">{d.appName}</Text>}
                  </Group>
                </div>
                <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
                  <Button variant="subtle" color="gray" size="compact-xs" leftSection={<IconTrash size={14} />}
                    aria-label={`${t('cancel_verification')} · ${d.domain}`} disabled={loading}
                    onClick={() => setWithdrawDomain(d.domain)}>
                    {t('cancel_verification')}
                  </Button>
                  <ActionIcon variant="subtle" color="gray" aria-label={`${t('settings')} · ${d.domain}`}
                    onClick={() => openSettingsModal(d)} disabled={loading}>
                    <IconSettings size={18} />
                  </ActionIcon>
                </Group>
              </div>
              {complete ? (
                <Group gap="xs" mt="sm">
                  <CustomBadge variant="dot" color="teal">{t('boarding_enabled_badge')}</CustomBadge>
                  <CustomBadge variant="dot" color="teal">{t('public')}</CustomBadge>
                </Group>
              ) : (
                <div className={styles.statusList}>
                  <div className={styles.statusRow}>
                    <div className={styles.statusMain}>
                      <span className={styles.statusIcon} aria-hidden>
                        <IconCheck size={16} color="var(--mantine-color-teal-6)" />
                      </span>
                      <Text size="sm" c="dimmed">{t('verified')}</Text>
                    </div>
                  </div>
                  <div className={styles.statusRow}>
                    <div className={styles.statusMain}>
                      <span className={styles.statusIcon} aria-hidden>
                        {d.isPublic ? (
                          <IconCheck size={16} color="var(--mantine-color-teal-6)" />
                        ) : (
                          <IconCircleDashed size={16} color="var(--mantine-color-dimmed)" />
                        )}
                      </span>
                      <Text size="sm" c={d.isPublic ? 'dimmed' : undefined} fw={d.isPublic ? undefined : 500}>
                        {t(d.isPublic ? 'public' : 'private')}
                      </Text>
                    </div>
                    {!d.isPublic && (
                      <Button variant="light" size="compact-xs" rightSection={<IconArrowRight size={13} />}
                        disabled={loading} onClick={() => setPublishDomain(d.domain)}>
                        {t('list_in_directory')}
                      </Button>
                    )}
                  </div>
                  <div className={styles.statusRow}>
                    <div className={styles.statusMain}>
                      <span className={styles.statusIcon} aria-hidden>
                        {d.boardingUrl ? (
                          <IconCheck size={16} color="var(--mantine-color-teal-6)" />
                        ) : (
                          <IconCircleDashed size={16} color="var(--mantine-color-dimmed)" />
                        )}
                      </span>
                      <Group gap={8} wrap="wrap">
                        <Text size="sm" c={d.boardingUrl ? 'dimmed' : undefined} fw={d.boardingUrl ? undefined : 500}>
                          {t('boarding_section')}
                        </Text>
                        <CustomBadge variant="light" color={d.boardingUrl ? 'teal' : 'gray'}>
                          {t(d.boardingUrl ? 'boarding_configured' : 'boarding_not_configured')}
                        </CustomBadge>
                      </Group>
                    </div>
                    {!d.boardingUrl && (
                      <Button variant="light" size="compact-xs" rightSection={<IconArrowRight size={13} />}
                        disabled={loading} onClick={() => openSettingsModal(d)}>
                        {t('boarding_configure')}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </Paper>
          );
        })}
      </Stack>

      <Modal opened={!!publishDomain} onClose={() => setPublishDomain(null)}
        title={t('list_in_directory')} centered size="sm">
        <Text fw={600}>{publishDomain}</Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setPublishDomain(null)}>{t('cancel')}</Button>
          <Button loading={loading} onClick={async () => {
            if (publishDomain && await onUpdateSettings(publishDomain, { isPublic: true })) setPublishDomain(null);
          }}>{t('make_public')}</Button>
        </Group>
      </Modal>
      <Modal
        opened={editingDomain !== null}
        onClose={() => setEditingDomain(null)}
        title={`${t('settings')} · ${editingDomain?.domain ?? ''}`}
        size="lg"
        centered
      >
        <Stack gap="xl">
          <SettingsSection title={t('directory_listing_section')}>
            <Switch
              role="switch"
              label={t('list_in_directory')}
              checked={isPublic}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                setIsPublic(checked);
                if (!checked) setSourceValidationError(null);
              }}
            />
            {isPublic && editingDomain && (
              <AppInfoSourceSelector
                key={editingDomain.domain}
                domain={editingDomain.domain}
                method={editingDomain.method === 'file' ? 'file' : 'oauth'}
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
                onChecking={setCheckingSource}
              />
            )}
            {isPublic && (!isExternalSelected || (sourcesUnchanged && !descriptionManaged)) && (
              <Textarea
                label={t('description_label')}
                description={`${description.length} / ${MAX_DESCRIPTION_LENGTH}`}
                placeholder={t('description_placeholder')}
                value={description}
                onChange={(event) => setDescription(event.currentTarget.value.slice(0, MAX_DESCRIPTION_LENGTH))}
                maxLength={MAX_DESCRIPTION_LENGTH}
                autosize
                minRows={2}
                maxRows={4}
              />
            )}
            {isPublic && (!isExternalSelected || (sourcesUnchanged && !atstoreCategoriesManaged)) && (
              <MultiSelect
                label={t('category_label')}
                placeholder={t('category_placeholder')}
                clearable
                searchable
                maxValues={20}
                value={normalizeCategorySlugs(categorySlugs)}
                onChange={(value) => setCategorySlugs(normalizeCategorySlugs(value))}
                data={normalizeCategorySlugs([...normalizeCategorySlugs(categories), ...domains.flatMap(getCategorySlugs), ...normalizeCategorySlugs(categorySlugs)]).sort().map((value) => ({
                  value,
                  label: categoryPathLabel(value),
                }))}
              />
            )}
          </SettingsSection>

          <SettingsSection title={t('app_basics')}>
            {editingDomain?.appName && <Text size="sm" fw={500}>{editingDomain.appName}</Text>}
            {(!hasAtStoreSelected || (savedHasAtStore && !editingDomain?.atstoreOAuthManaged)) && (manual ? (
              <Stack gap="sm">
                <Group align="flex-end" gap="xs" wrap="nowrap">
                  <TextInput
                    style={{ flex: 1 }}
                    label={t('oauth_client_id_label')}
                    description={t('oauth_client_id_description')}
                    placeholder="https://example.com/client-metadata.json"
                    value={oauthClientId}
                    onChange={(event) => setOauthClientId(event.currentTarget.value)}
                    type="url"
                  />
                  {oauthClientId && (
                    <Button variant="subtle" color="gray" size="sm" onClick={() => setOauthClientId('')}>
                      {t('clear')}
                    </Button>
                  )}
                </Group>
              </Stack>
            ) : (
              <Button variant="subtle" size="compact-xs" w="fit-content" onClick={() => setManual(true)}>
                {t('manual_entry')}
              </Button>
            ))}
            {(!hasAtStoreSelected || savedHasAtStore) && !isOauthManaged && (
              <Stack gap="sm">
                <TextInput
                  label={t('privacy_policy_url')}
                  description={t('policy_url_description')}
                  placeholder="https://example.com/legal/privacy"
                  value={privacyPolicyUrl}
                  onChange={(event) => setPrivacyPolicyUrl(event.currentTarget.value)}
                  type="url"
                />
                <TextInput
                  label={t('terms_of_service_url')}
                  description={t('policy_url_description')}
                  placeholder="https://example.com/legal/terms"
                  value={termsOfServiceUrl}
                  onChange={(event) => setTermsOfServiceUrl(event.currentTarget.value)}
                  type="url"
                />
              </Stack>
            )}
          </SettingsSection>

          <SettingsSection title={t('boarding_section')}>
            {editingDomain?.boardingUrl && (
              <Switch role="switch" label={t('boarding_disable')} checked={disableGate} onChange={(event) => {
                setDisableGate(event.currentTarget.checked);
                setBoardingUrlError(null);
              }} />
            )}

            <TextInput
              label={t('boarding_url_label')}
              aria-label={t('boarding_url_label')}
              description={t('boarding_url_description')}
              placeholder="https://example.com/callback"
              data-autofocus={!editingDomain?.boardingUrl || undefined}
              ref={boardingUrlRef}
              disabled={disableGate}
              required={!disableGate && sourcesUnchanged && isPublic === !!editingDomain?.isPublic}
              error={boardingUrlError}
              value={boardingUrl}
              onChange={(event) => { setBoardingUrl(event.currentTarget.value); setBoardingUrlError(null); }}
              type="url"
            />

            <Select
              label={t('boarding_mode_label')}
              description={t('boarding_mode_description')}
              disabled={disableGate}
              value={boardingMode}
              onChange={(value) => setBoardingMode(value || 'postmessage')}
              data={[
                { value: 'postmessage', label: t('boarding_mode_postmessage') },
                { value: 'post', label: t('boarding_mode_post') },
              ]}
            />
          </SettingsSection>

          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEditingDomain(null)}>
              {t('cancel')}
            </Button>
            <Button onClick={() => void saveSettings()} loading={loading} disabled={checkingSource}>
              {t('save')}
            </Button>
          </Group>
        </Stack>
      </Modal>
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
