import { Container, Stack, Text } from '@mantine/core';
import { PassportBook } from './PassportBook';
import { getTranslations } from 'next-intl/server';
import { getSessionAssociationsAndSettings } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';
import { AssociationListClient } from './AssociationListClient';
import { ExpressLoginSetting } from './ExpressLoginSetting';
import { RegisterForm } from './RegisterForm';
import { ShareSection } from './ShareSection';
import styles from './AssociationList.module.css';

export async function AssociationList() {
  const t = await getTranslations('Home');
  const uuid = await getSessionUuid();
  const { associations, expressLogin, expressTargetDid, expressDelay } = uuid
    ? await getSessionAssociationsAndSettings(uuid)
    : { associations: [], expressLogin: false, expressTargetDid: null, expressDelay: 'normal' as const };
  const count = associations.length;

  return (
    <div className="lp-hero">
      <Container size={568} className={styles.container}>
        {count === 0 ? (
          <PassportBook title={t('handles_title')} count={0}>
            <div className={styles.body}>
              <Stack gap="md">
                <Text fw={600} size="md">{t('first_handle')}</Text>
                <RegisterForm handleCount={0} ledger />
              </Stack>
            </div>
          </PassportBook>
        ) : (
          <Stack gap="md">
            <PassportBook title={t('handles_title')} count={count}>
              <AssociationListClient initialItems={associations.map(item => ({ ...item, profile: null }))} />
              <ExpressLoginSetting
                initialEnabled={expressLogin}
                initialTargetDid={expressTargetDid}
                initialDelay={expressDelay}
                handles={associations.map(item => ({ did: item.did, handle: item.handle }))}
              />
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
