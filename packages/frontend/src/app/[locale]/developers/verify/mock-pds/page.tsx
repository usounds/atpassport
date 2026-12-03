'use client';

import { Container, Paper, Title, Text, Button, Stack, Group, Box, Code, Divider, Alert } from '@mantine/core';
import { useSearchParams, useRouter, notFound } from 'next/navigation';
import { IconShieldCheck, IconArrowRight, IconAlertTriangle } from '@tabler/icons-react';
import { Suspense, useMemo } from 'react';

// Only allow redirects back to this app's own origin.
// The mock PDS is used by E2E tests against our own callback page,
// so arbitrary external destinations are never needed.
function toSameOriginUrl(uri: string | null): URL | null {
  if (!uri || typeof window === 'undefined') return null;
  try {
    const parsed = new URL(uri, window.location.origin);
    if (parsed.origin !== window.location.origin) return null;
    // Rebuild from the trusted origin so only path, query and hash come from input
    return new URL(`${parsed.pathname}${parsed.search}${parsed.hash}`, window.location.origin);
  } catch {
    return null;
  }
}

function MockPDSContent() {
  if (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_ENABLE_MOCK_PDS !== 'true') {
    notFound();
  }

  const searchParams = useSearchParams();
  const router = useRouter();

  const clientId = searchParams.get('client_id');
  const redirectUri = searchParams.get('redirect_uri');
  const state = searchParams.get('state');
  const scope = searchParams.get('scope');
  const loginHint = searchParams.get('login_hint');

  const isValidRedirect = useMemo(() => toSameOriginUrl(redirectUri) !== null, [redirectUri]);

  const handleApprove = () => {
    const callbackUrl = toSameOriginUrl(redirectUri);
    if (!callbackUrl) return;

    // AT Protocol OAuth typically uses query parameters for the authorization response
    callbackUrl.searchParams.set('code', 'mock-auth-code-12345');
    callbackUrl.searchParams.set('state', state || '');

    window.location.assign(callbackUrl.toString());
  };

  return (
    <Container size="xs" py="xl">
      <Paper withBorder p="xl" radius="md" shadow="sm">
        <Stack gap="md">
          <Group justify="center" gap="xs">
            <IconShieldCheck size={32} color="var(--mantine-color-blue-filled)" />
            <Title order={3}>Mock PDS (E2E Test)</Title>
          </Group>
          
          <Text size="sm" ta="center" c="dimmed">
            This is a mock OAuth provider for testing purposes.
          </Text>

          <Divider />

          <Box>
            <Text fw={700} size="sm">Client ID:</Text>
            <Code block>{clientId}</Code>
          </Box>

          <Box>
            <Text fw={700} size="sm">Redirect URI:</Text>
            <Code block>{redirectUri}</Code>
          </Box>

          {redirectUri && !isValidRedirect && (
            <Alert icon={<IconAlertTriangle size={16} />} title="Security Warning" color="red">
              The provided redirect URI is invalid. Only URLs on the same origin as this page are permitted.
            </Alert>
          )}

          <Box>
            <Text fw={700} size="sm">Requested Scopes:</Text>
            <Text size="xs">{scope}</Text>
          </Box>

          {loginHint && (
            <Box>
              <Text fw={700} size="sm">Login Hint (Handle):</Text>
              <Text size="sm">{loginHint}</Text>
            </Box>
          )}

          <Group grow mt="xl">
            <Button variant="outline" color="gray" onClick={() => router.back()}>
              Cancel
            </Button>
            <Button 
              color="blue" 
              rightSection={<IconArrowRight size={18} />}
              onClick={handleApprove}
              disabled={!isValidRedirect}
            >
              Approve
            </Button>
          </Group>
        </Stack>
      </Paper>
    </Container>
  );
}

export default function MockPDSPage() {
  return (
    <Suspense fallback={<div>Loading Mock PDS...</div>}>
      <MockPDSContent />
    </Suspense>
  );
}
