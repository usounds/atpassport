'use client';

import { AppInfoSourceSelector } from './AppInfoSourceSelector';
import {
  normalizeAppInfoSources,
  type AppInfoSource,
  type ExternalAppInfoSource,
} from '@/lib/app-info-source';
import { SimpleGrid, Stepper, Button, Group, TextInput, Textarea, Text, Stack, Paper, Box, Alert, Code, CopyButton, ActionIcon, Tooltip, Switch } from '@mantine/core';
import { IconCircleCheck, IconFileCheck, IconCopy, IconCheck, IconInfoCircle, IconServer } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import styles from './Portal.module.css';
import { isValidBoardingInput, stripHttpsPrefix, toHttpsUrl } from '@/lib/boarding-url';
import { MAX_APP_NAME_LENGTH, MAX_DESCRIPTION_LENGTH } from '@/lib/domain-metadata-limits';
import { domainSchema } from '@/lib/schemas';

interface VerifyDomainStepperProps {
  did: string;
  handle?: string;
  registeredDomains?: string[];
  onVerifyOAuth: (domain: string, isPublic: boolean, appInfoSources: AppInfoSource[], boardingUrl?: `https://${string}`, manualInfo?: { appName?: string; description?: string }) => void;
  onVerifyFile: (domain: string, isPublic: boolean, appInfoSources: AppInfoSource[], boardingUrl?: `https://${string}`, method?: 'file' | 'dns', manualInfo?: { appName?: string; description?: string }) => void;
  loading?: boolean;
}

export function VerifyDomainStepper({ did, handle, registeredDomains = [], onVerifyOAuth, onVerifyFile, loading }: VerifyDomainStepperProps) {
  const t = useTranslations('Developers');
  const [active, setActive] = useState(0);
  const [method, setMethod] = useState<'oauth' | 'file' | 'dns' | null>(null);
  const [domain, setDomain] = useState('');
  const [checkingSource, setCheckingSource] = useState(false);
  const [externalEnabled, setExternalEnabled] = useState(false);
  const [selectedSources, setSelectedSources] = useState<ExternalAppInfoSource[]>([]);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [appName, setAppName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [boardingEnabled, setBoardingEnabled] = useState(false);
  const [boardingUrl, setBoardingUrl] = useState('');
  const [boardingError, setBoardingError] = useState<string | null>(null);

  const nextStep = () => setActive((current) => (current < 3 ? current + 1 : current));
  const prevStep = () => setActive((current) => (current > 0 ? current - 1 : current));

  const resetSources = () => {
    setExternalEnabled(false);
    setSelectedSources([]);
    setSourceError(null);
    setAppName('');
    setDescription('');
  };

  const handleSelectMethod = (m: 'oauth' | 'file' | 'dns') => {
    resetSources();
    setMethod(m);
    setBoardingEnabled(false);
    setBoardingUrl('');
    setBoardingError(null);
    setDomain(m === 'oauth' ? handle ?? '' : '');
  };

  const normalizedDomain = domain.trim().toLowerCase();
  const normalizedHandle = handle?.toLowerCase();
  const isOwnDomain = !!normalizedHandle &&
    (normalizedDomain === normalizedHandle || normalizedDomain.endsWith('.' + normalizedHandle));
  const alreadyVerified = registeredDomains.some(item => item.toLowerCase() === normalizedDomain);
  const validDomain = domainSchema.safeParse(normalizedDomain).success && normalizedDomain.length <= (method === 'dns' ? 241 : 253);
  const oauthDomainError = alreadyVerified ? t('already_verified_message') :
    normalizedDomain && (!validDomain || !isOwnDomain) ? t('invalid_domain_format') : undefined;

  const canContinue = !!method && validDomain && !alreadyVerified && (method !== 'oauth' || isOwnDomain) && !checkingSource;
  const continueToBoarding = () => {
    if (!canContinue) return;
    if (isPublic && externalEnabled && selectedSources.length === 0) {
      setSourceError(t('app_info_source_required'));
      return;
    }
    setBoardingError(null);
    setActive(isPublic ? 2 : 3);
  };
  const validateBoarding = () => {
    if (!canContinue || (isPublic && externalEnabled && selectedSources.length === 0)) return false;
    if (isPublic && boardingEnabled && !isValidBoardingInput(boardingUrl, normalizedDomain, method!)) {
      setBoardingError(t(boardingUrl.trim() ? 'invalid_boarding_url' : 'boarding_url_required'));
      return false;
    }
    return true;
  };
  const submit = () => {
    if (!validateBoarding()) return;
    const appInfoSources: AppInfoSource[] =
      isPublic && externalEnabled ? normalizeAppInfoSources(selectedSources) : ['manual'];
    const verify = method === 'oauth' ? onVerifyOAuth : onVerifyFile;
    const loginUrl = isPublic && boardingEnabled ? toHttpsUrl(boardingUrl) : undefined;
    const manualInfo = isPublic && !externalEnabled && (appName.trim() || description.trim())
      ? { appName: appName.trim(), description: description.trim() } : undefined;
    if (manualInfo) {
      if (method === 'oauth') onVerifyOAuth(normalizedDomain, isPublic, appInfoSources, loginUrl || undefined, manualInfo);
      else onVerifyFile(normalizedDomain, isPublic, appInfoSources, loginUrl || undefined, method === 'dns' ? 'dns' : 'file', manualInfo);
    } else if (method === 'dns') onVerifyFile(normalizedDomain, isPublic, appInfoSources, loginUrl || undefined, 'dns');
    else if (loginUrl) verify(normalizedDomain, isPublic, appInfoSources, loginUrl);
    else verify(normalizedDomain, isPublic, appInfoSources);
  };

  const verificationString = `atpassport-verification: ${did}`;

  return (
    <Box>
      <Stepper active={active} size="sm" iconSize={32} onStepClick={loading ? undefined : (step) => { if (step !== 2 || isPublic) setActive(step); }} allowNextStepsSelect={false}>
        <Stepper.Step label={t('step_verify')}>
          <Stack gap="md" mt="xl">
            <SimpleGrid cols={{ base: 1, sm: 3 }}>
              <Paper component="button" type="button" c="var(--mantine-color-text)"
                withBorder
                px="lg"
                pb="lg"
                pt="lg"
                radius="md"
                disabled={loading || !handle}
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
                disabled={loading}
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
              <Paper component="button" type="button" c="var(--mantine-color-text)"
                withBorder p="lg" radius="md" disabled={loading}
                onClick={() => handleSelectMethod('dns')}
                style={{
                  cursor: 'pointer',
                  borderColor: method === 'dns' ? 'var(--passport-ink)' : undefined,
                  display: 'flex', flexDirection: 'column', justifyContent: 'center',
                }}>
                <Stack align="center" gap="sm">
                  <IconServer size={32} color="var(--passport-ink)" />
                  <Text fw={600}>{t('method_dns')}</Text>
                  <Text size="xs" c="dimmed" ta="center">{t('dns_description')}</Text>
                </Stack>
              </Paper>
            </SimpleGrid>
            {method && (method !== 'oauth' ? (
              <>
                <TextInput
                  label={t('domain_to_verify')}
                  placeholder={t('domain_placeholder')}
                  value={domain}
                  disabled={loading}
                  onChange={(e) => { resetSources(); setDomain(e.currentTarget.value); }}
                  error={alreadyVerified ? t('already_verified_message') : normalizedDomain && !validDomain ? t('invalid_domain_format') : undefined}
                  required
                />

                {method === 'dns' ? (
                  <Stack gap="sm">
                    <Text size="sm">{t('dns_verify_instruction')}</Text>
                    {[
                      { label: t('dns_record_name'), value: `_atpassport.${normalizedDomain || 'example.com'}` },
                      { label: t('dns_record_value'), value: `"did=${did}"` },
                    ].map(({ label, value }) => (
                      <TextInput key={label} label={label} value={value} readOnly
                        rightSection={
                          <CopyButton value={value} timeout={2000}>
                            {({ copied, copy }) => (
                              <ActionIcon aria-label={`${label} · ${t('copy')}`} variant="subtle" onClick={copy}>
                                {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                              </ActionIcon>
                            )}
                          </CopyButton>
                        } />
                    ))}
                  </Stack>
                ) : (
                  <>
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
                )}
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
            ))}
            <Group justify="flex-end">
              <Button onClick={nextStep} disabled={loading || !canContinue}>{t('next_step')}</Button>
            </Group>
          </Stack>
        </Stepper.Step>

        <Stepper.Step label={t('step_app_info')}>
          <Stack gap="lg" mt="xl">
            <Switch role="switch"
              label={t('list_in_directory')}
              checked={isPublic}
              disabled={loading}
              onChange={(e) => {
                const checked = e.currentTarget.checked;
                setIsPublic(checked);
                if (!checked) {
                  resetSources();
                  setBoardingEnabled(false);
                  setBoardingUrl('');
                }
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

            {isPublic && !externalEnabled && (
              <>
                <TextInput label={t('app_name_label')} placeholder={t('app_name_placeholder')}
                  maxLength={MAX_APP_NAME_LENGTH} value={appName} disabled={loading}
                  onChange={event => setAppName(event.currentTarget.value)} />
                <Textarea label={t('description_label')} placeholder={t('description_placeholder')}
                  maxLength={MAX_DESCRIPTION_LENGTH} value={description} disabled={loading}
                  onChange={event => setDescription(event.currentTarget.value)} />
              </>
            )}
            <Group justify="flex-end">
              <Button variant="subtle" disabled={loading} onClick={prevStep}>{t('go_back')}</Button>
              <Button onClick={continueToBoarding} disabled={loading || !canContinue}>
                {t('next_step')}
              </Button>
            </Group>
          </Stack>
        </Stepper.Step>

        <Stepper.Step label={t('boarding_section')} allowStepSelect={isPublic}>
          <Stack gap="lg" mt="xl">
            <Switch role="switch" label={t('boarding_enable_toggle')} checked={boardingEnabled}
              disabled={loading} onChange={(event) => {
                setBoardingEnabled(event.currentTarget.checked);
                setBoardingError(null);
              }} />
            {boardingEnabled && (
              <TextInput
                label={t('boarding_url_label')}
                description={t('boarding_url_description')}
                placeholder="example.com/callback"
                leftSection="https://"
                leftSectionWidth={72}
                leftSectionPointerEvents="none"
                classNames={{ section: styles.httpsPrefix, input: styles.httpsInput }}
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                disabled={loading}
                value={boardingUrl}
                error={boardingError}
                onChange={(event) => {
                  setBoardingUrl(stripHttpsPrefix(event.currentTarget.value));
                  setBoardingError(null);
                }}
              />
            )}
            <Group justify="flex-end">
              <Button variant="subtle" disabled={loading} onClick={prevStep}>{t('go_back')}</Button>
              <Button onClick={() => { if (validateBoarding()) nextStep(); }} disabled={loading || !canContinue}>{t('next_step')}</Button>
            </Group>
          </Stack>
        </Stepper.Step>

        <Stepper.Completed>
          <Stack gap="lg" mt="xl">
            <Text fw={600}>{t('registration_review')}</Text>
            <Paper withBorder p="md" radius="md">
              <Stack gap="md">
                {[
                  [t('step_verify'), normalizedDomain],
                  [t('method_label'), method ? t(`method_${method}`) : ''],
                  ...(method === 'dns' ? [[t('dns_record_name'), `_atpassport.${normalizedDomain}`], [t('dns_record_value'), `"did=${did}"`]] : []),
                  ...(method === 'file' ? [[t('file_content_label'), verificationString]] : []),
                  [t('directory_listing_section'), t(isPublic ? 'public' : 'private')],
                  ...(isPublic ? [[t('step_app_info'), externalEnabled ? selectedSources.map(source => source === 'atstore' ? 'at-store' : 'TOKIMEKI Atmosphere').join(', ') : t('manual_entry')]] : []),
                  ...(isPublic && !externalEnabled ? [[t('app_name_label'), appName || normalizedDomain], ...(description ? [[t('description_label'), description]] : [])] : []),
                  [t('boarding_section'), isPublic && boardingEnabled ? toHttpsUrl(boardingUrl) : t('boarding_not_configured')],
                ].map(([label, value]) => (
                  <Box key={label}>
                    <Text size="sm" c="dimmed">{label}</Text>
                    <Text fw={500} style={{ overflowWrap: 'anywhere' }}>{value}</Text>
                  </Box>
                ))}
              </Stack>
            </Paper>
            <Group justify="flex-end">
              <Button variant="subtle" disabled={loading} onClick={() => setActive(isPublic ? 2 : 1)}>{t('go_back')}</Button>
              <Button onClick={submit} loading={loading} disabled={!canContinue}>{t('register_app')}</Button>
            </Group>
          </Stack>
        </Stepper.Completed>
      </Stepper>
    </Box>
  );
}
