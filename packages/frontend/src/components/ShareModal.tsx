'use client';

import { useState, useEffect, useCallback } from 'react';
import { Modal, Button, Stack, Text, Group, ActionIcon, Tooltip, Center, Box, Loader, Paper } from '@mantine/core';
import { QRCodeSVG } from 'qrcode.react';
import { IconShare, IconCheck, IconDeviceMobile } from '@tabler/icons-react';
import { useTranslations, useLocale } from 'next-intl';

export interface ShareModalProps {
  opened: boolean;
  onClose: () => void;
}

export function ShareModal({ opened, onClose }: ShareModalProps) {
  const t = useTranslations('Share');
  const locale = useLocale();
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [failure, setFailure] = useState<'rateLimitExceeded' | 'generateFailed' | null>(null);

  const generateToken = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const response = await fetch('/api/share/create', { method: 'POST' });
      
      if (response.status === 429) {
        setFailure('rateLimitExceeded');
        return;
      }

      if (response.status !== 200) throw new Error(String(response.status));
      const data = await response.json();
      if (!data.token) throw new Error('Missing share token');
      setToken(data.token);
      setTimeLeft(300);
    } catch (error) {
      setFailure('generateFailed');
      console.error('Failed to generate sharing token', error);
    } finally {
      setLoading(false);
    }
  }, []);

  // Reset token state when the modal is closed to ensure a fresh token is generated upon next open
  useEffect(() => {
    if (!opened) {
      const timer = setTimeout(() => {
        setToken(null);
        setTimeLeft(0);
        setFailure(null);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [opened]);

  useEffect(() => {
    if (opened && !token && !loading && !failure) {
      const timer = setTimeout(() => generateToken(), 0);
      return () => clearTimeout(timer);
    }
  }, [opened, token, loading, failure, generateToken]);

  useEffect(() => {
    if (timeLeft > 0) {
      const timer = setTimeout(() => setTimeLeft(timeLeft - 1), 1000);
      return () => clearTimeout(timer);
    } else if (token) {
      const timer = setTimeout(() => setToken(null), 0);
      return () => clearTimeout(timer);
    }
  }, [timeLeft, token]);

  const shareUrl = token ? `${window.location.origin}/${locale}/share/${token}` : '';

  const handleCopy = () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareUrl)
        .then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        })
        .catch((err) => {
          console.error('Failed to copy using navigator.clipboard:', err);
          fallbackCopy();
        });
    } else {
      fallbackCopy();
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ url: shareUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        console.error('Failed to open the share menu:', error);
      }
    }

    handleCopy();
  };

  const fallbackCopy = () => {
    try {
      const textArea = document.createElement('textarea');
      textArea.value = shareUrl;
      textArea.style.top = '0';
      textArea.style.left = '0';
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      
      const successful = document.execCommand('copy');
      document.body.removeChild(textArea);
      
      if (successful) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } else {
        console.error('Fallback copy command was unsuccessful');
      }
    } catch (err) {
      console.error('Fallback copy failed:', err);
    }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <Modal 
      opened={opened} 
      onClose={onClose} 
      title={t('title')} 
      size="sm"
      radius="lg"
      styles={{
        header: { background: 'var(--mantine-primary-color-filled)', color: 'white', borderBottom: '2px solid var(--passport-gold)' },
        title: { fontSize: '1.2rem', fontWeight: 700, fontFamily: 'var(--font-display)' },
        close: { color: 'white', background: '#ffffff18' },
        body: { background: 'light-dark(#fffdf7, #282d36)' },
      }}
      closeOnClickOutside={false}
    >
      <Stack align="center" py="md">
        {loading ? (
          <Stack align="center" py="xl">
            <Loader size="lg" variant="dots" color="var(--passport-ink)" />
            <Text size="sm" c="dimmed" fw={500}>{t('generate')}...</Text>
          </Stack>
        ) : token ? (
          <Stack gap="md" align="center" w="100%" className="animate-slide-in">
            <Paper 
              p="lg" 
              radius="lg" 
              withBorder 
              shadow="sm"
              style={{ 
                backgroundColor: 'white',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                border: '4px solid var(--mantine-color-blue-0)'
              }}
            >
                <QRCodeSVG 
                  value={shareUrl} 
                  size={180} 
                  includeMargin={false} 
                  imageSettings={{
                    src: '/icon128.svg',
                    height: 40,
                    width: 40,
                    excavate: true,
                  }}
                />
            </Paper>
            
            <Stack gap={4} align="center">
              <Text size="sm" fw={600} c="var(--mantine-color-anchor)">
                {t('scanInstruction')}
              </Text>
              <Text size="xs" c="dimmed" ta="center" px="md">
                {t('description')}
              </Text>
            </Stack>

            <Stack gap="xs" w="100%">
              <Group gap={0} wrap="nowrap" style={{ 
                borderRadius: '12px', 
                overflow: 'hidden',
                border: '1px solid var(--mantine-color-default-border)',
                backgroundColor: 'var(--mantine-color-default-hover)' 
              }}>
                <Box px="md" py="xs" style={{ flex: 1, overflow: 'hidden' }}>
                  <Text
                    data-testid="share-url"
                    size="xs"
                    truncate
                    c="var(--mantine-color-text)"
                    ff="monospace"
                  >
                    {shareUrl}
                  </Text>
                </Box>
                <Tooltip label={copied ? t('copied') : t('shareUrl')} withArrow>
                  <ActionIcon 
                    variant="filled" 
                    color={copied ? 'teal' : 'blue'} 
                    onClick={handleShare} 
                    size="lg"
                    radius={0}
                    aria-label={t('shareUrl')}
                    style={{ height: '36px', width: '44px' }}
                  >
                    {copied ? <IconCheck size={18} /> : <IconShare size={18} />}
                  </ActionIcon>
                </Tooltip>
              </Group>

              <Center mt="xs">
                <Group gap={6} align="center">
                  <IconDeviceMobile size={14} style={{ color: 'var(--mantine-color-orange-6)' }} />
                  <Text size="xs" fw={500} c="light-dark(#95400f, #ffbf80)" title={t('expiryNotice')}>
                    {t('expiryNotice')} ({formatTime(timeLeft)})
                  </Text>
                </Group>
              </Center>
            </Stack>
          </Stack>
        ) : failure ? (
          <Stack align="center" py="md">
            <Text size="sm" c="red" ta="center" fw={500}>
              {t(failure)}
            </Text>
            <Button variant="outline" onClick={generateToken} radius="xl">
              {t('generate')}
            </Button>
          </Stack>
        ) : null}
      </Stack>
    </Modal>
  );
}
