import { Container, Stack, Text, Title } from '@mantine/core';
import { PassportBook } from './PassportBook';
import { getTranslations } from 'next-intl/server';
import { getSessionAssociationsAndSettings } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';
import { AssociationListClient } from './AssociationListClient';
import { ExpressLoginSetting } from './ExpressLoginSetting';
import { RegisterForm } from './RegisterForm';
import { ShareSection } from './ShareSection';
import { PassportVisual } from './PassportVisual';
import styles from './AssociationList.module.css';

export async function AssociationList() {
  const t = await getTranslations('Home');
  const uuid = await getSessionUuid();
  const { associations, expressLogin } = uuid
    ? await getSessionAssociationsAndSettings(uuid)
    : { associations: [], expressLogin: false };
  const count = associations.length;

  return (
    <div className="lp-hero">
      <Container size={568} className={styles.container}>
        {count === 0 ? (
          <Stack align="center" gap="md" ta="center">
            <Title order={1} size="h2" className="lp-display">{t('handles_title')}</Title>
            <PassportVisual blank />
            <Text fw={600} size="lg">{t('first_handle')}</Text>
            <RegisterForm ledger />
          </Stack>
        ) : (
          <Stack gap="md">
            <PassportBook title={t('handles_title')} count={count}>
              <AssociationListClient initialItems={associations.map(item => ({ ...item, profile: null }))} />
              {count === 1 && <ExpressLoginSetting initialEnabled={expressLogin} />}
              <div className={styles.add}>
                <RegisterForm handleCount={count} ledger />
              </div>
            </PassportBook>
            <ShareSection />
          </Stack>
        )}
      </Container>
    </div>
  );
}
