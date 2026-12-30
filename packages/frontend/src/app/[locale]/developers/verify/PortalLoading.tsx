import { Box, Group, Skeleton, Stack, VisuallyHidden } from '@mantine/core';
import { useTranslations } from 'next-intl';
import styles from './Portal.module.css';

export function PortalLoading({ listOnly = false }: { listOnly?: boolean }) {
  const t = useTranslations('Developers');
  return (
    <Stack gap="lg" role="status" aria-live="polite">
      <VisuallyHidden>{t(listOnly ? 'fetching' : 'portal_loading')}</VisuallyHidden>
      {!listOnly && (
        <Box className={styles.accountBar} aria-hidden>
          <Group justify="space-between" wrap="nowrap" gap="md">
            <Group gap="sm" wrap="nowrap">
              <Skeleton circle height={34} animate={false} className={styles.skeleton} />
              <Skeleton height={14} width={140} animate={false} className={styles.skeleton} />
            </Group>
            <Skeleton height={30} width={82} radius="sm" animate={false} className={styles.skeleton} />
          </Group>
        </Box>
      )}
      <div className={styles.masterDetail} aria-hidden>
        <div className={styles.domainSidebar}>
          {[0, 1].map(index => (
            <div className={styles.domainNavItem} key={index}>
              <Group gap={8} wrap="nowrap">
                <Skeleton height={16} width={20} animate={false} className={styles.skeleton} />
                <Skeleton height={14} width="65%" animate={false} className={styles.skeleton} />
              </Group>
              <Group gap={6} mt={8}>
                <Skeleton height={18} width={54} radius="xl" animate={false} className={styles.skeleton} />
                <Skeleton height={18} width={94} radius="xl" animate={false} className={styles.skeleton} />
              </Group>
            </div>
          ))}
          <div className={styles.addNavItem}>
            <Skeleton height={16} width={16} animate={false} className={styles.skeleton} />
            <Skeleton height={14} width={112} animate={false} className={styles.skeleton} />
          </div>
        </div>
        <div className={styles.domainDetail}>
          <div className={styles.detailHeader}>
            <Skeleton height={24} width="45%" animate={false} className={styles.skeleton} />
            <Skeleton height={22} width={88} animate={false} className={styles.skeleton} />
          </div>
          <div>
            {[0, 1].map(index => (
              <div className={styles.settingsSection} key={index}>
                <Skeleton height={14} width={108} animate={false} className={styles.skeleton} />
                <Group gap="sm">
                  <Skeleton height={20} width={38} radius="xl" animate={false} className={styles.skeleton} />
                  <Skeleton height={14} width={148} animate={false} className={styles.skeleton} />
                </Group>
              </div>
            ))}
          </div>
          <div className={styles.detailFooter}>
            <Skeleton height={36} width={80} animate={false} className={styles.skeleton} />
            <Skeleton height={36} width={80} animate={false} className={styles.skeleton} />
          </div>
        </div>
      </div>
    </Stack>
  );
}
