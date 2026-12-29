'use client';

import { AppInfoSourceSelector } from './AppInfoSourceSelector';
import {
  normalizeAppInfoSources,
  type AppInfoSource,
  type ExternalAppInfoSource,
} from '@/lib/app-info-source';
import { SimpleGrid, Stepper, Button, Group, TextInput, Text, Stack, Paper, Box, Alert, Code, CopyButton, ActionIcon, Tooltip, Switch } from '@mantine/core';
import { IconCircleCheck, IconFileCheck, IconCopy, IconCheck, IconInfoCircle } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { domainSchema } from '@/lib/schemas';

interface VerifyDomainStepperProps {
  did: string;
  handle?: string;
  registeredDomains?: string[];
  onVerifyOAuth: (domain: string, isPublic: boolean, appInfoSources: AppInfoSource[]) => void;
  onVerifyFile: (domain: string, isPublic: boolean, appInfoSources: AppInfoSource[]) => void;
  loading?: boolean;
}

export function VerifyDomainStepper({ did, handle, registeredDomains = [], onVerifyOAuth, onVerifyFile, loading }: VerifyDomainStepperProps) {
  const t = useTranslations('Developers');
  const [active, setActive] = useState(0);
  const [method, setMethod] = useState<'oauth' | 'file' | null>(null);
  const [domain, setDomain] = useState('');
  const [checkingSource, setCheckingSource] = useState(false);
  const [externalEnabled, setExternalEnabled] = useState(false);
  const [selectedSources, setSelectedSources] = useState<ExternalAppInfoSource[]>([]);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(true);

  const nextStep = () => setActive((current) => (current < 2 ? current + 1 : current));
  const prevStep = () => setActive((current) => (current > 0 ? current - 1 : current));

  const resetSources = () => {
    setExternalEnabled(false);
    setSelectedSources([]);
    setSourceError(null);
  };

  const handleSelectMethod = (m: 'oauth' | 'file') => {
    resetSources();
    setMethod(m);
    setDomain(m === 'oauth' ? handle ?? '' : '');
    nextStep();
  };

  const normalizedDomain = domain.trim().toLowerCase();
  const normalizedHandle = handle?.toLowerCase();
  const isOwnDomain = !!normalizedHandle &&
    (normalizedDomain === normalizedHandle || normalizedDomain.endsWith('.' + normalizedHandle));
  const alreadyVerified = registeredDomains.some(item => item.toLowerCase() === normalizedDomain);
  const validDomain = domainSchema.safeParse(normalizedDomain).success && normalizedDomain.length <= 253;
  const oauthDomainError = alreadyVerified ? t('already_verified_message') :
    normalizedDomain && (!validDomain || !isOwnDomain) ? t('invalid_domain_format') : undefined;

  const verificationString = `atpassport-verification: ${did}`;

  return (
    <Box>
      <Stepper active={active} onStepClick={loading ? undefined : setActive} allowNextStepsSelect={false}>
        <Stepper.Step label={t('step_method')} description={t('method_label')} icon={<IconInfoCircle size={18} />}>
          <Stack gap="md" mt="xl">
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <Paper component="button" type="button" c="var(--mantine-color-text)"
                withBorder 
                px="lg"
                pb="lg"
                pt="lg"
                radius="md" 
                disabled={!handle}
                onClick={() => handleSelectMethod('oauth')}
                style={{ 
                  cursor: !handle ? 'not-allowed' : 'pointer',
                  borderColor: method === 'oauth' ? 'var(--passport-ink)' : undefined,
                  position: 'relative'
                }}
              >
                <Stack align="center" gap="sm">
                  <IconCircleCheck size={32} color={!handle ? 'var(--mantine-color-gray-5)' : 'var(--passport-ink)'} />
                  <Text fw={600} c={!handle ? 'dimmed' : undefined}>{t('method_oauth')}</Text>
                  <Text size="xs" c="dimmed" ta="center">{t('oauth_description')}</Text>
                </Stack>
              </Paper>

              <Paper component="button" type="button" c="var(--mantine-color-text)"
                withBorder 
                p="lg" 
                radius="md" 
                onClick={() => handleSelectMethod('file')}
                style={{ 
                  cursor: 'pointer', 
                  borderColor: method === 'file' ? 'var(--passport-ink)' : undefined,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center'
                }}
              >
                <Stack align="center" gap="sm">
                  <IconFileCheck size={32} color="var(--mantine-color-orange-filled)" />
                  <Text fw={600}>{t('method_file')}</Text>
                  <Text size="xs" c="dimmed" ta="center">{t('file_description')}</Text>
                </Stack>
              </Paper>
            </SimpleGrid>
          </Stack>
        </Stepper.Step>

        <Stepper.Step label={t('step_verify')} description={t('verify_now')} icon={<IconCircleCheck size={18} />}>
          <Stack gap="lg" mt="xl">
            {method === 'file' ? (
              <>
                <TextInput
                  label={t('domain_to_verify')}
                  placeholder={t('domain_placeholder')}
                  value={domain}
                  disabled={loading}
                  onChange={(e) => { resetSources(); setDomain(e.currentTarget.value); }}
                  required
                />
                
                <Alert color="blue" icon={<IconInfoCircle size={16} />}>
                  <Text size="sm">{t('file_verify_instruction')}</Text>
                </Alert>

                <Box>
                  <Text size="xs" fw={700} mb={4}>{t('file_content_label')}</Text>
                  <Group gap={0} align="stretch">
                    <Code block style={{ flex: 1, minWidth: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', padding: '12px', borderTopRightRadius: 0, borderBottomRightRadius: 0 }}>
                      {verificationString}
                    </Code>
                    <CopyButton value={verificationString} timeout={2000}>
                      {({ copied, copy }) => (
                        <Tooltip label={copied ? t('copied') : t('copy')} withArrow position="right">
                          <ActionIcon 
                            color={copied ? 'teal' : 'gray'} 
                            variant="light" 
                            aria-label={copied ? t('copied') : t('copy')}
                            onClick={copy} 
                            size={42}
                            style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0 }}
                          >
                            {copied ? <IconCheck size={20} /> : <IconCopy size={20} />}
                          </ActionIcon>
                        </Tooltip>
                      )}
                    </CopyButton>
                  </Group>
                </Box>
              </>
            ) : (
              <TextInput
                label={t('domain_to_verify')}
                description={t('oauth_verify_intro', { handle: handle || '' })}
                value={domain}
                disabled={loading}
                onChange={(event) => { resetSources(); setDomain(event.currentTarget.value); }}
                error={oauthDomainError}
                required
              />
            )}

            <Switch role="switch"
              label={t('list_in_directory')}
              checked={isPublic}
              disabled={loading}
              onChange={(e) => {
                const checked = e.currentTarget.checked;
                setIsPublic(checked);
                if (!checked) resetSources();
              }}
            />
            {isPublic && (
              <AppInfoSourceSelector
                key={method + ':' + domain}
                domain={normalizedDomain}
                method={method ?? 'file'}
                externalEnabled={externalEnabled}
                selectedSources={selectedSources}
                disabled={loading || (method === 'oauth' && (!isOwnDomain || !validDomain || alreadyVerified))}
                validationError={sourceError}
                onExternalEnabledChange={(enabled) => {
                  setExternalEnabled(enabled);
                  setSourceError(null);
                }}
                onSelectedSourcesChange={(sources) => {
                  setSelectedSources(sources);
                  if (sources.length > 0) setSourceError(null);
                }}
                onChecking={setCheckingSource}
              />
            )}

            <Group justify="flex-end">
              <Button variant="subtle" disabled={loading} onClick={prevStep}>{t('cancel')}</Button>
              <Button 
                onClick={() => {
                  if (isPublic && externalEnabled && selectedSources.length === 0) {
                    setSourceError(t('app_info_source_required'));
                    return;
                  }
                  const appInfoSources: AppInfoSource[] =
                    isPublic && externalEnabled ? normalizeAppInfoSources(selectedSources) : ['manual'];
                  if (method === 'oauth') onVerifyOAuth(normalizedDomain, isPublic, appInfoSources);
                  else onVerifyFile(domain, isPublic, appInfoSources);
                }}
                loading={loading}
                disabled={
                  checkingSource || (method === 'oauth' && (!isOwnDomain || !validDomain || alreadyVerified)) ||
                  (method === 'file' && !domain.trim())
                }
                leftSection={<IconCircleCheck size={16} />}
              >
                {t('verify_now')}
              </Button>
            </Group>
          </Stack>
        </Stepper.Step>

        <Stepper.Completed>
          <Stack align="center" py="xl" gap="md">
            <IconCircleCheck size={48} color="var(--mantine-color-green-filled)" />
            <Text fw={700} size="lg">{t('success_title')}</Text>
            <Text size="sm" c="dimmed">
               {t('success_message', { domain })}
            </Text>
          </Stack>
        </Stepper.Completed>
      </Stepper>
    </Box>
  );
}
