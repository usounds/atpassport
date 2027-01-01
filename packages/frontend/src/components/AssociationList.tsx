import { PassportBook } from './PassportBook';
import { getTranslations } from 'next-intl/server';
import { getSessionAssociationsAndSettings } from '@/lib/models';
import { getSessionUuid } from '@/lib/session';
import { AssociationListClient } from './AssociationListClient';
import { ExpressLoginSetting } from './ExpressLoginSetting';
import { RegisterForm } from './RegisterForm';
import { ShareSection } from './ShareSection';

export async function AssociationList() {
  const t = await getTranslations('Home');
  const uuid = await getSessionUuid();
  const { associations, expressLogin, expressTargetDid, expressDelay } = uuid
    ? await getSessionAssociationsAndSettings(uuid)
    : { associations: [], expressLogin: false, expressTargetDid: null, expressDelay: 'normal' as const };
  const count = associations.length;

  return (
    <div className="flex-1 bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 md:py-20">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
          {count === 0 ? (
            <PassportBook variant="refreshed" title={t('handles_title')} count={0}>
              <div className="relative z-10 flex flex-col gap-4 bg-brand-paper px-5 py-6 [overflow-wrap:anywhere] dark:bg-card">
                <p className="text-base font-semibold">{t('first_handle')}</p>
                <RegisterForm handleCount={0} ledger />
              </div>
            </PassportBook>
          ) : (
            <>
              <PassportBook variant="refreshed" title={t('handles_title')} count={count}>
                <AssociationListClient initialItems={associations.map(item => ({ ...item, profile: null }))} />
                <div aria-hidden="true" className="relative z-10 mx-4 h-px bg-border" />
                <div className="relative z-10 bg-brand-paper dark:bg-card">
                  <ExpressLoginSetting
                    initialEnabled={expressLogin}
                    initialTargetDid={expressTargetDid}
                    initialDelay={expressDelay}
                    handles={associations.map(item => ({ did: item.did, handle: item.handle }))}
                  />
                </div>
                <div aria-hidden="true" className="relative z-10 mx-4 h-px bg-border" />
                <div className="relative z-10 bg-brand-paper px-4 py-3 dark:bg-card">
                  <RegisterForm handleCount={count} ledger />
                </div>
              </PassportBook>
              <ShareSection />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
