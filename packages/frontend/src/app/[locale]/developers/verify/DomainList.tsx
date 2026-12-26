import styles from './Portal.module.css';
import { useState } from 'react';
import { Table, ActionIcon, Group, Text, Menu, Stack, Center, Loader, Box, LoadingOverlay, Modal, TextInput, Button } from '@mantine/core';
import { IconDotsVertical, IconTrash, IconWorld, IconShieldCheck, IconFileCheck, IconEye, IconEyeOff, IconSettings } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import { CustomBadge } from '@/components/CustomBadge';
import { NetAtpassportVerifyList } from '@/lexicons/index';

interface DomainListProps {
  domains: NetAtpassportVerifyList.Domain[];
  onWithdraw: (domain: string) => void;
  onUpdateSettings: (
    domain: string,
    isPublic: boolean,
    privacyPolicyUrl?: string | null,
    termsOfServiceUrl?: string | null,
  ) => Promise<boolean>;
  loading?: boolean;
  listLoading?: boolean;
}

export function DomainList({ domains, onWithdraw, onUpdateSettings, loading, listLoading }: DomainListProps) {
  const locale = useLocale();
  const t = useTranslations('Developers');
  const [editingDomain, setEditingDomain] = useState<NetAtpassportVerifyList.Domain | null>(null);
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState('');
  const [termsOfServiceUrl, setTermsOfServiceUrl] = useState('');

  const openFedCmSettings = (domain: NetAtpassportVerifyList.Domain) => {
    setEditingDomain(domain);
    setPrivacyPolicyUrl(domain.privacyPolicyUrl ?? '');
    setTermsOfServiceUrl(domain.termsOfServiceUrl ?? '');
  };

  const saveFedCmSettings = async () => {
    if (!editingDomain) return;
    const saved = await onUpdateSettings(
      editingDomain.domain,
      editingDomain.isPublic,
      privacyPolicyUrl,
      termsOfServiceUrl,
    );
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
                <Group gap="xs">
                  <IconWorld size={16} color="var(--passport-ink)" />
                  <Text size="sm" fw={600}>{d.domain}</Text>
                  {d.isPublic ? (
                    <CustomBadge variant="dot" color="green">{t('public')}</CustomBadge>
                  ) : (
                     <CustomBadge variant="dot" color="gray">{t('private')}</CustomBadge>
                  )}
                </Group>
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
                        onClick={() => void onUpdateSettings(d.domain, !d.isPublic)}
                        disabled={loading}
                      >
                        {d.isPublic ? t('make_private') : t('make_public')}
                      </Menu.Item>

                      <Menu.Item
                        leftSection={<IconSettings size={14} />}
                        onClick={() => openFedCmSettings(d)}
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
        centered
      >
        <Stack gap="md">
          <Text size="sm" c="dimmed">{t('fedcm_settings_description')}</Text>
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
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEditingDomain(null)}>
              {t('cancel')}
            </Button>
            <Button onClick={() => void saveFedCmSettings()} loading={loading}>
              {t('save')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Box>
  );
}
