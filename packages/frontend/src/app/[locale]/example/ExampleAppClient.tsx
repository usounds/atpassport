'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Container, Title, Text, Stack, TextInput, ActionIcon, Group, Button, Paper, Divider, Table, Box, Tabs } from '@mantine/core';
import { IconPlus, IconTrash, IconUserCircle, IconUserPlus, IconSettings, IconRefresh, IconAlertTriangle } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useRouter, usePathname } from 'next/navigation';
import { AtPassport, AtPassportError, requestHandleAssist, setAtpstateCookie, type AtPassportResolvedResult } from '@atpassport/client/core';
import { AtPassportButton, AtPassportIcon, AtPassportUI } from '@atpassport/client/ui';
import { CustomBadge } from '@/components/CustomBadge';
import { atpstateCookieOptions } from '@/lib/atpstate-cookie';

interface AuthResult {
  source?: 'callback' | 'boarding';
  username: string | null;
  did: string | null;
  pdsUrl: string | null;
  atpstate?: string | null;
  customParams: Record<string, string>;
}

type SupportedLang = 'en' | 'ja' | 'pt' | 'de' | 'fr' | 'es';

interface ExampleAppClientProps {
  locale: string;
  initialResult?: AuthResult | null;
  /** AtPassportError code from parsing the callback, if it failed. */
  initialError?: string | null;
}

const emptySubscribe = () => () => {};

function toSameOriginPath(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const isAllowedProtocol =
      parsed.protocol === 'https:' ||
      (window.location.hostname === 'localhost' && parsed.protocol === 'http:');
    if (!isAllowedProtocol || parsed.origin !== window.location.origin) {
      return null;
    }
    const relativePath = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    return relativePath.startsWith('/') && !relativePath.startsWith('//')
      ? relativePath
      : null;
  } catch {
    return null;
  }
}

export function ExampleAppClient({ locale, initialResult, initialError = null }: ExampleAppClientProps) {
  const t = useTranslations('Example');
  const router = useRouter();
  const pathname = usePathname();

  const [customParams, setCustomParams] = useState<{ key: string; value: string }[]>([
    { key: 'sample', value: 'hello' }
  ]);

  const [suggestHandle, setSuggestHandle] = useState('');
  const [assistedHandle, setAssistedHandle] = useState('');
  const assistedHandleRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<AuthResult | null>(initialResult || null);
  const [boardingError, setBoardingError] = useState<string | null>(null);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const boardingPromiseRef = useRef<Promise<AtPassportResolvedResult> | null>(null);
  const callbackError = boardingError ?? initialError;

  const demoPassport = useMemo(() => {
    if (!mounted) return null;
    return new AtPassport({
      callbackUrl: window.location.origin + pathname,
      baseUrl: window.location.origin,
      lang: locale as SupportedLang,
      fedcm: true,
      cookie: atpstateCookieOptions(window.location.protocol),
    });
  }, [mounted, locale, pathname]);

  useEffect(() => {
    if (result || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('atpboarding') !== '1') return;
    if (!demoPassport) return;

    // Guard against React Strict Mode double invocation so the one-time ticket is consumed once.
    if (!boardingPromiseRef.current) {
      boardingPromiseRef.current = demoPassport.resolveCallback();
    }
    const promise = boardingPromiseRef.current;

    let active = true;
    void promise
      .then((resolved) => {
        if (!active) return;
        setBoardingError(null);
        setResult({
          source: resolved.source,
          username: resolved.username,
          did: resolved.did,
          pdsUrl: resolved.pdsUrl,
          atpstate: resolved.atpstate,
          customParams: resolved.customParams as Record<string, string>,
        });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof AtPassportError) {
          setBoardingError(error.code);
        } else {
          setBoardingError('invalid_ticket');
        }
      });

    return () => {
      active = false;
    };
  }, [demoPassport, result]);

  const addParam = () => setCustomParams([...customParams, { key: '', value: '' }]);
  const removeParam = (index: number) => setCustomParams(customParams.filter((_, i) => i !== index));
  const updateParam = (index: number, field: 'key' | 'value', val: string) => {
    const next = [...customParams];
    next[index][field] = val;
    setCustomParams(next);
  };

  const getParamsObj = () => {
    const paramsObj: Record<string, string> = {};
    customParams.forEach(p => {
      if (p.key.trim()) paramsObj[p.key.trim()] = p.value;
    });
    return paramsObj;
  };

  const handleLogin = () => {
    const atp = new AtPassport({
      callbackUrl: window.location.origin + window.location.pathname,
      baseUrl: window.location.origin,
      lang: locale as SupportedLang
    });
    const { url, atpstate } = atp.generateAuthUrl(getParamsObj());
    setAtpstateCookie(atpstate, atpstateCookieOptions(window.location.protocol));
    const nextPath = toSameOriginPath(url);
    if (nextPath) {
      router.push(nextPath);
    } else {
      console.error('Invalid redirect URL (same-origin HTTPS required):', url);
    }
  };

  const handleInputAssist = async () => {
    const isLocal = window.location.hostname === 'localhost';
    const assistResult = await requestHandleAssist({
      targetInput: assistedHandleRef.current ?? undefined,
      configURL: isLocal ? `${window.location.origin}/fedcm/config.json` : undefined,
      fallback: async () => {
        handleLogin();
        return null;
      },
      onError: (error) => console.debug('[Example] FedCM handle assist ended:', error),
    });

    if (assistResult) {
      setAssistedHandle(assistResult.username);
    }
  };

  const handleAdd = () => {
    if (!suggestHandle) return;
    const atp = new AtPassport({
      callbackUrl: window.location.origin + window.location.pathname,
      baseUrl: window.location.origin,
      lang: locale as SupportedLang
    });
    const { url, atpstate } = atp.generateAddUrl(suggestHandle, getParamsObj());
    setAtpstateCookie(atpstate, atpstateCookieOptions(window.location.protocol));
    const nextPath = toSameOriginPath(url);
    if (nextPath) {
      router.push(nextPath);
    } else {
      console.error('Invalid redirect URL (same-origin HTTPS required):', url);
    }
  };

  const handleReset = () => {
    boardingPromiseRef.current = null;
    setResult(null);
    setBoardingError(null);
    router.replace(pathname);
  };

  const uiTexts = AtPassportUI[locale as SupportedLang] || AtPassportUI.en;

  const CustomParamsEditor = (
    <Stack gap="sm">
      <Group gap="xs">
        <IconSettings size={16} color="var(--mantine-color-gray-6)" />
        <Text size="sm" fw={600} c="dimmed">{t('custom_params')}</Text>
      </Group>
      
      <Stack gap="xs">
        {customParams.map((p, i) => (
          <Group key={i} gap="xs" align="flex-start">
            <TextInput
              placeholder={t('param_key')}
              aria-label={t('param_key')}
              value={p.key}
              onChange={(e) => updateParam(i, 'key', e.currentTarget.value)}
              style={{ flex: 1 }}
              radius="md"
              size="xs"
            />
            <TextInput
              placeholder={t('param_value')}
              aria-label={t('param_value')}
              value={p.value}
              onChange={(e) => updateParam(i, 'value', e.currentTarget.value)}
              style={{ flex: 1 }}
              radius="md"
              size="xs"
            />
            <ActionIcon
              color="red"
              variant="light"
              onClick={() => removeParam(i)}
              aria-label={t('remove_param')}
              size="sm"
              radius="md"
              mt={4}
            >
              <IconTrash size={14} />
            </ActionIcon>
          </Group>
        ))}
      </Stack>
 
      <Button
        variant="subtle"
        leftSection={<IconPlus size={14} />}
        onClick={addParam}
        size="xs"
        radius="md"
        w="fit-content"
      >
        {t('add_param')}
      </Button>
    </Stack>
  );

  return (
    <Container size="sm" py="xl" style={{ maxWidth: 600 }}>
      <Stack gap="xl">
        <header>
          <Box mb="md">
            <Title order={2} mb={4}>{t('title')}</Title>
            <Text c="dimmed" size="sm">{t('description')}</Text>
          </Box>
        </header>

        {!result && callbackError && (
          <Alert
            data-testid="example-callback-error"
            variant="light"
            color={callbackError === 'access_denied' ? 'gray' : 'red'}
            icon={<IconAlertTriangle size={18} />}
            title={callbackError === 'access_denied' ? t('cancelled_title') : t('callback_error_title')}
          >
            <Text size="sm">
              {callbackError === 'access_denied' ? t('cancelled_message') : t('callback_error_message')}
            </Text>
            <Text size="xs" c="dimmed" ff="monospace" mt={4}>code: {callbackError}</Text>
          </Alert>
        )}

        {!result ? (
          <Tabs variant="pills" defaultValue="auth" radius="md">
            <Tabs.List grow mb="md">
              <Tabs.Tab value="auth" leftSection={<IconUserCircle size={16} />}>
                {t('tab_auth')}
              </Tabs.Tab>
              <Tabs.Tab value="add" leftSection={<IconUserPlus size={16} />}>
                {t('tab_add')}
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="auth">
              <Paper withBorder p="xl" radius="lg" shadow="sm">
                <Stack gap="xl">
                  <Stack gap="md">
                    <Box>
                      <Text fw={600} size="sm" mb={4}>{t('auth_flow_title')}</Text>
                      <Text size="xs" c="dimmed">{t('auth_flow_description')}</Text>
                    </Box>

                    <TextInput
                      ref={assistedHandleRef}
                      label={t('fedcm_input_label')}
                      description={t('fedcm_input_description')}
                      placeholder="example.bsky.social"
                      value={assistedHandle}
                      onChange={(event) => setAssistedHandle(event.currentTarget.value)}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      radius="md"
                    />

                    <Button
                      variant="light"
                      color="blue"
                      onClick={handleInputAssist}
                      leftSection={<AtPassportIcon size={22} />}
                      fullWidth
                      radius="md"
                      size="md"
                    >
                      {t('fedcm_input_button')}
                    </Button>

                    <Divider label={t('redirect_fallback')} labelPosition="center" />
                    
                    <Button
                      variant="filled"
                      color="blue"
                      onClick={handleLogin}
                      leftSection={<AtPassportIcon size={24} />}
                      fullWidth
                      radius="md"
                      size="md"
                    >
                      {uiTexts.title}
                    </Button>

                    {demoPassport && (
                      <>
                        <Divider label={t('v11_button_label')} labelPosition="center" />
                        <AtPassportButton
                          passport={demoPassport}
                          customParams={getParamsObj()}
                          onSelect={(picked) => setAssistedHandle(picked.username)}
                          onError={(err) => {
                            if (err instanceof AtPassportError) {
                              setBoardingError(err.code);
                            }
                          }}
                          style={{ width: '100%' }}
                        />
                        <Text size="xs" c="dimmed">{t('boarding_demo_note')}</Text>
                      </>
                    )}
                  </Stack>

                  <Divider variant="dashed" />
                  {CustomParamsEditor}
                </Stack>
              </Paper>
            </Tabs.Panel>

            <Tabs.Panel value="add">
              <Paper withBorder p="xl" radius="lg" shadow="sm">
                <Stack gap="xl">
                  <Stack gap="md">
                    <Box>
                      <Text fw={600} size="sm" mb={4}>{t('add_flow_title')}</Text>
                      <Text size="xs" c="dimmed">{t('add_flow_description')}</Text>
                    </Box>

                    <TextInput
                      label={t('register_handle')}
                      placeholder="example.bsky.social"
                      value={suggestHandle}
                      onChange={(e) => setSuggestHandle(e.currentTarget.value)}
                      radius="md"
                    />

                    <Button
                      variant="outline"
                      color="blue"
                      onClick={handleAdd}
                      disabled={!suggestHandle}
                      fullWidth
                      radius="md"
                      size="md"
                    >
                      {uiTexts.add}
                    </Button>
                  </Stack>

                  <Divider variant="dashed" />
                  {CustomParamsEditor}
                </Stack>
              </Paper>
            </Tabs.Panel>
          </Tabs>
        ) : (
          <Paper withBorder p="xl" radius="lg" shadow="sm">
            <Stack gap="lg">
              <Group justify="space-between">
                <Title order={4}>{t('result')}</Title>
                <CustomBadge color="blue" variant="light">{t('callback_received')}</CustomBadge>
              </Group>
              
              <Divider />

              <Box>
                <Table verticalSpacing="sm">
                  <Table.Tbody>
                    <Table.Tr>
                      <Table.Td fw={600} w={140}>{t('source_label')}</Table.Td>
                      <Table.Td>
                        <Text span ff="monospace" size="sm">{result.source ?? 'callback'}</Text>
                      </Table.Td>
                    </Table.Tr>
                    <Table.Tr>
                      <Table.Td fw={600} w={140}>username</Table.Td>
                      <Table.Td><Text span ff="monospace" size="sm">{result.username}</Text></Table.Td>
                    </Table.Tr>
                    <Table.Tr>
                      <Table.Td fw={600}>did</Table.Td>
                      <Table.Td><Text span ff="monospace" size="sm" style={{ wordBreak: 'break-all' }}>{result.did}</Text></Table.Td>
                    </Table.Tr>
                    <Table.Tr>
                      <Table.Td fw={600}>pdsurl</Table.Td>
                      <Table.Td><Text span ff="monospace" size="sm" style={{ wordBreak: 'break-all' }}>{result.pdsUrl}</Text></Table.Td>
                    </Table.Tr>
                    <Table.Tr>
                      <Table.Td fw={600}>atpstate</Table.Td>
                      <Table.Td><Text span ff="monospace" size="sm" style={{ wordBreak: 'break-all' }}>{result.atpstate}</Text></Table.Td>
                    </Table.Tr>
                  </Table.Tbody>
                </Table>
              </Box>

              {Object.keys(result.customParams).length > 0 && (
                <Box>
                  <Text size="sm" fw={700} mb="sm" c="dimmed">{t('returned_params')}</Text>
                  <Table withTableBorder withColumnBorders>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>{t('param_key')}</Table.Th>
                        <Table.Th>{t('param_value')}</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {Object.entries(result.customParams).map(([k, v]) => (
                        <Table.Tr key={k}>
                          <Table.Td><Text size="sm" fw={500}>{k}</Text></Table.Td>
                          <Table.Td><Text span ff="monospace" size="sm">{v}</Text></Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Box>
              )}

              <Divider />
              <Button 
                variant="light" 
                color="gray" 
                leftSection={<IconRefresh size={16} />} 
                onClick={handleReset}
                fullWidth
                radius="md"
              >
                {t('try_another')}
              </Button>
            </Stack>
          </Paper>
        )}
      </Stack>
    </Container>
  );
}
