import styles from './Portal.module.css';
import { useState } from 'react';
import {
  Table,
  ActionIcon,
  Group,
  Text,
  Menu,
  Stack,
  Center,
  Loader,
  Box,
  LoadingOverlay,
  Modal,
  TextInput,
  Textarea,
  Select,
  Button,
  Divider,
  Paper,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconDotsVertical,
  IconTrash,
  IconWorld,
  IconShieldCheck,
  IconFileCheck,
  IconEye,
  IconEyeOff,
  IconSettings,
  IconRefresh,
  IconDownload,
} from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import { CustomBadge } from '@/components/CustomBadge';
import { NetAtpassportVerifyList } from '@/lexicons/index';

export interface DomainSettingsPatch {
  isPublic: boolean;
  privacyPolicyUrl?: string | null;
  termsOfServiceUrl?: string | null;
  oauthClientId?: string | null;
  description?: string | null;
  category?: string | null;
  boardingUrl?: string | null;
  boardingMode?: string | null;
  syncMetadata?: boolean;
}

interface DomainListProps {
  domains: NetAtpassportVerifyList.Domain[];
  onWithdraw: (domain: string) => void;
  onUpdateSettings: (domain: string, patch: DomainSettingsPatch) => Promise<boolean>;
  loading?: boolean;
  listLoading?: boolean;
}

const CATEGORY_VALUES = ['social', 'blog', 'media', 'tools', 'other'] as const;
const MAX_DESCRIPTION_LENGTH = 160;

export function DomainList({ domains, onWithdraw, onUpdateSettings, loading, listLoading }: DomainListProps) {
  const locale = useLocale();
  const t = useTranslations('Developers');
  const dirT = useTranslations('Directory');
  const [editingDomain, setEditingDomain] = useState<NetAtpassportVerifyList.Domain | null>(null);
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState('');
  const [termsOfServiceUrl, setTermsOfServiceUrl] = useState('');
  const [oauthClientId, setOauthClientId] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [boardingUrl, setBoardingUrl] = useState('');
  const [boardingMode, setBoardingMode] = useState<string>('postmessage');
  const [atstoreLoading, setAtstoreLoading] = useState(false);

  const openSettingsModal = (domain: NetAtpassportVerifyList.Domain) => {
    setEditingDomain(domain);
    setPrivacyPolicyUrl(domain.privacyPolicyUrl ?? '');
    setTermsOfServiceUrl(domain.termsOfServiceUrl ?? '');
    setOauthClientId(domain.oauthClientId ?? '');
    setDescription(domain.description ?? '');
    setCategory(domain.category ?? null);
    setBoardingUrl(domain.boardingUrl ?? '');
    setBoardingMode(domain.boardingMode ?? 'postmessage');
  };

  const toChangedNullableUpdate = (nextVal: string, prevVal?: string): string | null | undefined => {
    const next = nextVal.trim();
    const prev = (prevVal ?? '').trim();
    if (next === prev) return undefined;
    return next === '' ? null : next;
  };

  const saveSettings = async (options: { syncMetadata?: boolean } = {}) => {
    if (!editingDomain) return;
    const trimmedOauthClientId = oauthClientId.trim();
    const isOauthManaged = trimmedOauthClientId !== '';
    const trimmedBoardingUrl = boardingUrl.trim();

    const patch: DomainSettingsPatch = {
      isPublic: editingDomain.isPublic,
    };

    const nextOauthClientId = toChangedNullableUpdate(oauthClientId, editingDomain.oauthClientId);
    if (nextOauthClientId !== undefined) patch.oauthClientId = nextOauthClientId;

    const nextDescription = toChangedNullableUpdate(description, editingDomain.description);
    if (nextDescription !== undefined) patch.description = nextDescription;

    const prevCategory = editingDomain.category ?? null;
    if (category !== prevCategory) patch.category = category;

    const nextBoardingUrl = toChangedNullableUpdate(boardingUrl, editingDomain.boardingUrl);
    if (nextBoardingUrl !== undefined) patch.boardingUrl = nextBoardingUrl;

    if (trimmedBoardingUrl === '') {
      if (editingDomain.boardingMode) patch.boardingMode = null;
    } else {
      const prevMode = editingDomain.boardingUrl
        ? (editingDomain.boardingMode ?? 'postmessage')
        : null;
      if (boardingMode !== prevMode) patch.boardingMode = boardingMode;
    }

    if (!isOauthManaged) {
      const nextPrivacyPolicyUrl = toChangedNullableUpdate(privacyPolicyUrl, editingDomain.privacyPolicyUrl);
      if (nextPrivacyPolicyUrl !== undefined) patch.privacyPolicyUrl = nextPrivacyPolicyUrl;

      const nextTermsOfServiceUrl = toChangedNullableUpdate(termsOfServiceUrl, editingDomain.termsOfServiceUrl);
      if (nextTermsOfServiceUrl !== undefined) patch.termsOfServiceUrl = nextTermsOfServiceUrl;
    }

    if (options.syncMetadata) {
      patch.syncMetadata = true;
    }

    const hasChanges = Object.keys(patch).some((key) => key !== 'isPublic');
    if (!hasChanges) {
      setEditingDomain(null);
      return;
    }

    const saved = await onUpdateSettings(editingDomain.domain, patch);
    if (saved) setEditingDomain(null);
  };

  const handleLoadFromAtStore = async () => {
    if (!editingDomain) return;
    setAtstoreLoading(true);
    try {
      const res = await fetch('/api/developers/atstore-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: editingDomain.domain }),
      });

      if (!res.ok) {
        notifications.show({
          title: t('error_title'),
          message: t('atstore_lookup_failed'),
          color: 'red',
        });
        return;
      }

      const payload = (await res.json()) as {
        found?: boolean;
        data?: {
          description?: string | null;
          category?: string | null;
          clientMetadataUrl?: string | null;
        } | null;
      };

      if (!payload.found || !payload.data) {
        notifications.show({
          title: t('atstore_load'),
          message: t('atstore_not_found'),
          color: 'gray',
        });
        return;
      }

      if (payload.data.clientMetadataUrl) {
        setOauthClientId(payload.data.clientMetadataUrl);
      }
      if (payload.data.description) {
        setDescription(payload.data.description.slice(0, MAX_DESCRIPTION_LENGTH));
      }
      if (payload.data.category && (CATEGORY_VALUES as readonly string[]).includes(payload.data.category)) {
        setCategory(payload.data.category);
      }

      notifications.show({
        title: t('success_title'),
        message: t('atstore_loaded'),
        color: 'green',
      });
    } catch {
      notifications.show({
        title: t('error_title'),
        message: t('atstore_lookup_failed'),
        color: 'red',
      });
    } finally {
      setAtstoreLoading(false);
    }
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

  return (
    <Box style={{ position: 'relative' }}>
      <LoadingOverlay
        visible={!!listLoading}
        overlayProps={{ radius: 'sm', blur: 1 }}
        loaderProps={{ color: 'blue', variant: 'bars', size: 'sm' }}
        zIndex={10}
      />
      <Table verticalSpacing="md" className={styles.domains}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('domain_input_label')}</Table.Th>
            <Table.Th>{t('method_label')}</Table.Th>
            <Table.Th>{t('last_verified')}</Table.Th>
            <Table.Th style={{ width: 56 }}></Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {domains.map((d) => (
            <Table.Tr key={d.domain}>
              <Table.Td>
                <Stack gap={2}>
                  <Group gap="xs">
                    <IconWorld size={16} color="var(--passport-ink)" />
                    <Text size="sm" fw={600}>{d.domain}</Text>
                    {d.isPublic ? (
                      <CustomBadge variant="dot" color="green">{t('public')}</CustomBadge>
                    ) : (
                      <CustomBadge variant="dot" color="gray">{t('private')}</CustomBadge>
                    )}
                    {d.category && (
                      <CustomBadge variant="light" color="blue">
                        {dirT(`category_${d.category}` as Parameters<typeof dirT>[0])}
                      </CustomBadge>
                    )}
                    {d.boardingUrl && (
                      <CustomBadge variant="light" color="teal">{t('boarding_enabled_badge')}</CustomBadge>
                    )}
                  </Group>
                  {d.appName && (
                    <Text size="xs" c="dimmed">{d.appName}</Text>
                  )}
                </Stack>
              </Table.Td>
              <Table.Td>
                <Group gap={4}>
                  {d.method === 'file' ? (
                    <IconFileCheck size={14} color="var(--mantine-color-orange-6)" />
                  ) : (
                    <IconShieldCheck size={14} color="var(--passport-ink)" />
                  )}
                  <Text size="xs" c="dimmed">
                    {d.method === 'file' ? t('method_file') : t('method_oauth')}
                  </Text>
                </Group>
              </Table.Td>
              <Table.Td>
                <Text size="xs" c="dimmed" suppressHydrationWarning>
                  <span className={styles.dateLabel}>{t('last_verified')} · </span>
                  {new Date(d.verifiedAt).toLocaleDateString(locale)}
                </Text>
              </Table.Td>
              <Table.Td>
                <Group justify="flex-end">
                  <Menu shadow="md" width={200} position="bottom-end">
                    <Menu.Target>
                      <ActionIcon variant="default" radius="md" aria-label={`${t('settings')} · ${d.domain}`}>
                        <IconDotsVertical size={16} />
                      </ActionIcon>
                    </Menu.Target>

                    <Menu.Dropdown>
                      <Menu.Label>{t('settings')}</Menu.Label>
                      <Menu.Item
                        leftSection={d.isPublic ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                        onClick={() => void onUpdateSettings(d.domain, { isPublic: !d.isPublic })}
                        disabled={loading}
                      >
                        {d.isPublic ? t('make_private') : t('make_public')}
                      </Menu.Item>

                      <Menu.Item
                        leftSection={<IconSettings size={14} />}
                        onClick={() => openSettingsModal(d)}
                        disabled={loading}
                      >
                        {t('fedcm_settings')}
                      </Menu.Item>

                      <Menu.Divider />

                      <Menu.Item
                        color="red"
                        leftSection={<IconTrash size={14} />}
                        onClick={() => onWithdraw(d.domain)}
                        disabled={loading}
                      >
                        {t('cancel_verification')}
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>

      <Modal
        opened={editingDomain !== null}
        onClose={() => setEditingDomain(null)}
        title={t('fedcm_settings')}
        size="lg"
        centered
      >
        <Stack gap="md">
          <Group justify="space-between" align="center">
            <Text size="sm" c="dimmed" style={{ flex: 1 }}>
              {t('app_settings_description')}
            </Text>
            <Button
              variant="light"
              size="xs"
              leftSection={<IconDownload size={14} />}
              onClick={() => void handleLoadFromAtStore()}
              loading={atstoreLoading}
              disabled={loading}
            >
              {t('atstore_load')}
            </Button>
          </Group>

          <Divider label={t('oauth_metadata_section')} labelPosition="left" />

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

          {editingDomain?.oauthClientId && (
            <Paper withBorder p="sm" radius="md">
              <Stack gap={4}>
                <Group justify="space-between" align="center">
                  <Text size="xs" fw={600}>{t('oauth_synced_preview')}</Text>
                  <Button
                    variant="subtle"
                    size="xs"
                    leftSection={<IconRefresh size={12} />}
                    onClick={() => void saveSettings({ syncMetadata: true })}
                    loading={loading}
                  >
                    {t('oauth_resync')}
                  </Button>
                </Group>
                <Text size="xs" c="dimmed">client_name: {editingDomain.appName ?? '—'}</Text>
                <Text size="xs" c="dimmed">client_uri: {editingDomain.appUrl ?? '—'}</Text>
                <Text size="xs" c="dimmed">policy_uri: {editingDomain.privacyPolicyUrl ?? '—'}</Text>
                <Text size="xs" c="dimmed">tos_uri: {editingDomain.termsOfServiceUrl ?? '—'}</Text>
                {editingDomain.metadataSyncedAt && (
                  <Text size="xs" c="dimmed">
                    {t('oauth_synced_at')}: {new Date(editingDomain.metadataSyncedAt).toLocaleString(locale)}
                  </Text>
                )}
              </Stack>
            </Paper>
          )}

          <Divider label={t('directory_listing_section')} labelPosition="left" />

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

          <Select
            label={t('category_label')}
            placeholder={t('category_placeholder')}
            clearable
            value={category}
            onChange={setCategory}
            data={CATEGORY_VALUES.map((value) => ({
              value,
              label: dirT(`category_${value}` as Parameters<typeof dirT>[0]),
            }))}
          />

          <Divider label={t('boarding_section')} labelPosition="left" />

          <TextInput
            label={t('boarding_url_label')}
            description={t('boarding_url_description')}
            placeholder="https://example.com/callback"
            value={boardingUrl}
            onChange={(event) => setBoardingUrl(event.currentTarget.value)}
            type="url"
          />

          <Select
            label={t('boarding_mode_label')}
            description={t('boarding_mode_description')}
            value={boardingMode}
            onChange={(value) => setBoardingMode(value || 'postmessage')}
            data={[
              { value: 'postmessage', label: t('boarding_mode_postmessage') },
              { value: 'post', label: t('boarding_mode_post') },
            ]}
          />

          <Divider label={t('fedcm_settings')} labelPosition="left" />

          <Text size="xs" c="dimmed">
            {isOauthManaged ? t('policy_managed_by_oauth') : t('fedcm_settings_description')}
          </Text>
          <TextInput
            label={t('privacy_policy_url')}
            description={t('policy_url_description')}
            placeholder="https://example.com/legal/privacy"
            value={privacyPolicyUrl}
            onChange={(event) => setPrivacyPolicyUrl(event.currentTarget.value)}
            disabled={isOauthManaged}
            type="url"
          />
          <TextInput
            label={t('terms_of_service_url')}
            description={t('policy_url_description')}
            placeholder="https://example.com/legal/terms"
            value={termsOfServiceUrl}
            onChange={(event) => setTermsOfServiceUrl(event.currentTarget.value)}
            disabled={isOauthManaged}
            type="url"
          />

          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEditingDomain(null)}>
              {t('cancel')}
            </Button>
            <Button onClick={() => void saveSettings()} loading={loading}>
              {t('save')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Box>
  );
}
