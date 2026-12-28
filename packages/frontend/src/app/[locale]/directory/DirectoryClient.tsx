'use client';

import { Group, Title, Avatar, Anchor, Text } from '@mantine/core';
import { IconShieldCheck as TablerShieldCheck } from '@tabler/icons-react';
import { useEffect } from 'react';
import { useProfileStore } from '@/lib/profile-store';
import styles from './Directory.module.css';
import type { VerifiedDomain } from '@/lib/security';

interface DirectoryClientProps {
  initialDomains: VerifiedDomain[];
  translations: {
    no_domains: string;
    verified_by: string;
  };
}

export default function DirectoryClient({ initialDomains, translations }: DirectoryClientProps) {
  const profiles = useProfileStore(state => state.profiles);
  const fetchProfiles = useProfileStore(state => state.fetchProfiles);

  useEffect(() => {
    const dids = initialDomains.map(d => d.verifiedByDid);
    if (dids.length === 0) return;
    void fetchProfiles(dids);
  }, [initialDomains, fetchProfiles]);

  if (!initialDomains.length) return <Text ta="center" py="xl">{translations.no_domains}</Text>;

  return (
    <div className={styles.grid}>
      {initialDomains.map(domain => {
        const profile = profiles[domain.verifiedByDid];
        return (
          <article key={domain.domain} className={styles.card}>
            <Group wrap="nowrap" justify="space-between" gap="xs" mb="sm">
              <Title order={2} size="h4" dir="ltr">{domain.domain}</Title>
              <span className={styles.seal} aria-hidden>
                <TablerShieldCheck size={19} />
              </span>
            </Group>
            <Group wrap="nowrap" className={styles.owner} gap={8}>
              <Avatar src={profile?.avatar} radius="xl" size={26} />
              <Text size="xs" style={{ flexShrink: 0 }}>{translations.verified_by}</Text>
              <Anchor
                href={`https://bsky.app/profile/${domain.verifiedByDid}`}
                target="_blank"
                rel="noopener noreferrer"
                size="sm"
                truncate="end"
                title={profile?.handle ? `@${profile.handle}` : domain.verifiedByDid}
              >
                {profile?.handle ? `@${profile.handle}` : domain.verifiedByDid}
              </Anchor>
            </Group>
          </article>
        );
      })}
    </div>
  );
}
