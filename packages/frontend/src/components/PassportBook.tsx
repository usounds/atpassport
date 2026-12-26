import { Container, Group, Text, Title } from '@mantine/core';
import Image from 'next/image';
import { PassportMark } from './PassportMark';
import type { ReactNode } from 'react';
import { MAX_HANDLES } from '@/lib/handle-limit';
import styles from './AssociationList.module.css';

export const passportModalStyles = {
  content: {
    background: 'transparent',
    overflow: 'hidden',
    boxShadow: '0 20px 48px -21px #102f5855, 0 2px 5px #102f5814',
  },
  header: {
    background: 'var(--mantine-primary-color-filled)',
    color: 'white',
    borderBottom: '2px solid var(--passport-gold)',
    padding: '16px 20px',
  },
  title: {
    fontSize: '1.15rem',
    fontWeight: 700,
    fontFamily: 'var(--font-display)',
  },
  close: {
    color: 'white',
    background: '#ffffff18',
    border: '1px solid #ffffff33',
  },
  body: {
    background: 'light-dark(#fffdf7, #282d36)',
    padding: '20px',
    maxHeight: 'calc(90dvh - 72px)',
    overflowY: 'auto',
  },
} as const;

export function PassportBook({ title, destination, count, children }: {
  title: string;
  destination?: { label: string; domain: string };
  count?: number;
  children: ReactNode;
}) {
  return (
    <div className={styles.book}>
      <header className={styles.cover}>
        <Group gap={8}>
          <Image src="/icon128.svg" alt="" width={18} height={18} />
          <b className="lp-display">@passport</b>
          <PassportMark />
        </Group>
        <Group justify="space-between" wrap="nowrap" mt="md">
          <Title order={1} size="h2" className="lp-display" style={{ overflowWrap: 'anywhere' }}>{title}</Title>
          {count !== undefined && <span className={styles.count}>{count} / {MAX_HANDLES}</span>}
        </Group>
        {destination && (
          <Group gap={10} mt="xs" wrap="nowrap" className={styles.destination}>
            <Text size="xs" fw={600} c="var(--passport-gold)" style={{ flexShrink: 0 }}>{destination.label}</Text>
            <Text size="md" fw={600} dir="ltr">{destination.domain}</Text>
          </Group>
        )}
      </header>
      {children}
    </div>
  );
}

export function PassportPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="lp-hero">
      <Container size={568} className={styles.container}>
        <PassportBook title={title}>
          <div className={styles.body}>{children}</div>
        </PassportBook>
      </Container>
    </div>
  );
}
