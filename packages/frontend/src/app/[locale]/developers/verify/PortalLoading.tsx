import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import {
  portalAccountBar,
  portalAddNavItemBase,
  portalDetailFooter,
  portalDetailHeader,
  portalDomainDetail,
  portalDomainNavItemBase,
  portalDomainSidebar,
  portalMasterDetail,
} from './portal-layout';

const SKELETON_MOTION = 'motion-reduce:animate-none';

export function PortalLoading({ listOnly = false }: { listOnly?: boolean }) {
  const t = useTranslations('Developers');

  return (
    <div className="flex min-w-0 flex-col gap-6" role="status">
      <span className="sr-only">{t(listOnly ? 'fetching' : 'portal_loading')}</span>
      {!listOnly && (
        <div className={portalAccountBar} aria-hidden="true">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <Skeleton className={`size-[34px] shrink-0 rounded-full ${SKELETON_MOTION}`} />
              <Skeleton className={`h-3.5 w-[140px] max-w-full ${SKELETON_MOTION}`} />
            </div>
            <Skeleton className={`h-[30px] w-[82px] shrink-0 rounded-md ${SKELETON_MOTION}`} />
          </div>
        </div>
      )}
      <div className={portalMasterDetail} aria-hidden="true">
        <div className={portalDomainSidebar}>
          {[0, 1].map(index => (
            <div className={portalDomainNavItemBase} key={index}>
              <div className="flex items-center gap-2">
                <Skeleton className={`h-4 w-5 shrink-0 ${SKELETON_MOTION}`} />
                <Skeleton className={`h-3.5 w-[65%] max-w-full ${SKELETON_MOTION}`} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Skeleton className={`h-[18px] w-[54px] rounded-full ${SKELETON_MOTION}`} />
                <Skeleton className={`h-[18px] w-[94px] rounded-full ${SKELETON_MOTION}`} />
              </div>
            </div>
          ))}
          <div className={portalAddNavItemBase}>
            <Skeleton className={`size-4 shrink-0 ${SKELETON_MOTION}`} />
            <Skeleton className={`h-3.5 w-[112px] max-w-full ${SKELETON_MOTION}`} />
          </div>
        </div>
        <div className={portalDomainDetail}>
          <div className={portalDetailHeader}>
            <Skeleton className={`h-6 w-[45%] max-w-full ${SKELETON_MOTION}`} />
            <Skeleton className={`h-[22px] w-[88px] shrink-0 ${SKELETON_MOTION}`} />
          </div>
          <div className="flex flex-col gap-6">
            {[0, 1].map(index => (
              <div
                key={index}
                className={
                  index > 0
                    ? 'flex flex-col gap-3 border-t border-border pt-6'
                    : 'flex flex-col gap-3'
                }
              >
                <Skeleton className={`h-3.5 w-[108px] ${SKELETON_MOTION}`} />
                <div className="flex flex-wrap items-center gap-2">
                  <Skeleton className={`h-5 w-[38px] rounded-full ${SKELETON_MOTION}`} />
                  <Skeleton className={`h-3.5 w-[148px] max-w-full ${SKELETON_MOTION}`} />
                </div>
              </div>
            ))}
          </div>
          <div className={portalDetailFooter}>
            <Skeleton className={`h-9 w-20 ${SKELETON_MOTION}`} />
            <Skeleton className={`h-9 w-20 ${SKELETON_MOTION}`} />
          </div>
        </div>
      </div>
    </div>
  );
}
