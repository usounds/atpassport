'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { useTranslations } from 'next-intl';
import { cn } from 'cn';
import {
  IconCheck,
  IconCircleCheck,
  IconFileCheck,
  IconInfoCircle,
  IconLoader2,
  IconMinus,
  IconServer,
} from '@tabler/icons-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AppInfoSourceSelector } from './AppInfoSourceSelector';
import { PortalHttpsField } from './PortalHttpsField';
import { VerificationCopyButton } from './VerificationCopyButton';
import {
  normalizeAppInfoSources,
  type AppInfoSource,
  type ExternalAppInfoSource,
} from '@/lib/app-info-source';
import { isValidBoardingInput, stripHttpsPrefix, toHttpsUrl } from '@/lib/boarding-url';
import { MAX_APP_NAME_LENGTH, MAX_DESCRIPTION_LENGTH } from '@/lib/domain-metadata-limits';
import { domainSchema } from '@/lib/schemas';

interface VerifyDomainStepperProps {
  did: string;
  handle?: string;
  registeredDomains?: string[];
  onVerifyOAuth: (domain: string, isPublic: boolean, appInfoSources: AppInfoSource[], boardingUrl?: `https://${string}`, manualInfo?: { appName?: string; description?: string }) => void;
  onVerifyFile: (domain: string, isPublic: boolean, appInfoSources: AppInfoSource[], boardingUrl?: `https://${string}`, method?: 'file' | 'dns', manualInfo?: { appName?: string; description?: string }) => void;
  loading?: boolean;
}

type Method = 'oauth' | 'file' | 'dns';

const STEP_HEADING_CLASS =
  'm-0 min-w-0 scroll-mt-24 rounded-sm font-heading text-lg leading-[1.35] font-bold [overflow-wrap:anywhere] focus:outline-hidden data-[focus-ring=visible]:ring-2 data-[focus-ring=visible]:ring-ring data-[focus-ring=visible]:ring-offset-2 data-[focus-ring=visible]:ring-offset-background data-[focus-ring=visible]:forced-colors:outline-2 data-[focus-ring=visible]:forced-colors:outline-offset-2 data-[focus-ring=visible]:forced-colors:outline-[Highlight]';

const FIELD_ERROR_CLASS = 'm-0 text-sm leading-relaxed text-destructive-subtle-foreground';

const DEFAULT_HEADING_ANCHOR_TOP = 96;

function getHeadingAnchorTop(): number {
  if (typeof document === 'undefined') return DEFAULT_HEADING_ANCHOR_TOP;
  const fontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const rootFontSize = Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 16;
  return rootFontSize * 6;
}

type StepState = 'current' | 'completed' | 'skipped' | 'upcoming';

const MODALITY_KEYS = ['Tab', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export function VerifyDomainStepper({ did, handle, registeredDomains = [], onVerifyOAuth, onVerifyFile, loading }: VerifyDomainStepperProps) {
  const t = useTranslations('Developers');
  const uid = useId();
  const [active, setActive] = useState(0);
  const [method, setMethod] = useState<Method | null>(null);
  const [domain, setDomain] = useState('');
  const [checkingSource, setCheckingSource] = useState(false);
  const [externalEnabled, setExternalEnabled] = useState(false);
  const [selectedSources, setSelectedSources] = useState<ExternalAppInfoSource[]>([]);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [appName, setAppName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [boardingEnabled, setBoardingEnabled] = useState(false);
  const [boardingUrl, setBoardingUrl] = useState('');
  const [boardingError, setBoardingError] = useState<string | null>(null);
  const [visibleFocusStep, setVisibleFocusStep] = useState<number | null>(null);
  const [visitedAppInfo, setVisitedAppInfo] = useState(false);

  const stepHeadingRefs = useRef<Array<HTMLHeadingElement | null>>([null, null, null]);
  const reviewHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const boardingInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFocusRef = useRef<{ target: number; showFocusRing: boolean } | null>(null);
  const lastInputModalityRef = useRef<'keyboard' | 'pointer'>('keyboard');

  const stepIds = [`${uid}-step-verify`, `${uid}-step-app-info`, `${uid}-step-boarding`];
  const reviewHeadingId = `${uid}-review`;
  const domainInputId = `${uid}-domain`;
  const domainErrorId = `${uid}-domain-error`;
  const oauthDescriptionId = `${uid}-oauth-description`;
  const dnsNameInputId = `${uid}-dns-name`;
  const dnsValueInputId = `${uid}-dns-value`;
  const listSwitchId = `${uid}-list-in-directory`;
  const listSwitchLabelId = `${uid}-list-in-directory-label`;
  const appNameInputId = `${uid}-app-name`;
  const descriptionInputId = `${uid}-description`;
  const boardingSwitchId = `${uid}-boarding-enabled`;
  const boardingSwitchLabelId = `${uid}-boarding-enabled-label`;
  const boardingUrlInputId = `${uid}-boarding-url`;

  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (pending === null) return;
    pendingFocusRef.current = null;
    const { target, showFocusRing } = pending;
    setVisibleFocusStep(showFocusRing ? target : null);
    if (target === 1) setVisitedAppInfo(true);
    const heading = target === 3
      ? reviewHeadingRef.current
      : stepHeadingRefs.current[target] ?? null;
    if (!heading) return;
    const rect = heading.getBoundingClientRect();
    const anchorTop = getHeadingAnchorTop();
    const isOutOfView =
      rect.height > 0 && (rect.top < anchorTop || rect.bottom > window.innerHeight);
    if (isOutOfView && typeof heading.scrollIntoView === 'function') {
      const prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      heading.scrollIntoView({
        block: 'start',
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    }
    heading.focus({ preventScroll: true });
  }, [active]);

  const goTo = (target: number, event?: ReactMouseEvent<HTMLButtonElement>) => {
    if (target === active) return;
    const modality: 'keyboard' | 'pointer' = event
      ? (event.detail === 0 ? 'keyboard' : 'pointer')
      : lastInputModalityRef.current;
    pendingFocusRef.current = { target, showFocusRing: modality === 'keyboard' };
    setActive(target);
  };

  const handleRootPointerDownCapture = () => {
    lastInputModalityRef.current = 'pointer';
    setVisibleFocusStep(null);
  };

  const handleRootKeyDownCapture = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (MODALITY_KEYS.includes(event.key)) {
      lastInputModalityRef.current = 'keyboard';
    }
  };

  const resetSources = () => {
    setExternalEnabled(false);
    setSelectedSources([]);
    setSourceError(null);
    setAppName('');
    setDescription('');
  };

  const handleSelectMethod = (nextMethod: Method) => {
    resetSources();
    setMethod(nextMethod);
    setBoardingEnabled(false);
    setBoardingUrl('');
    setBoardingError(null);
    setDomain(nextMethod === 'oauth' ? handle ?? '' : '');
  };

  const normalizedDomain = domain.trim().toLowerCase();
  const normalizedHandle = handle?.toLowerCase();
  const isOwnDomain = !!normalizedHandle &&
    (normalizedDomain === normalizedHandle || normalizedDomain.endsWith('.' + normalizedHandle));
  const alreadyVerified = registeredDomains.some(item => item.toLowerCase() === normalizedDomain);
  const validDomain = domainSchema.safeParse(normalizedDomain).success && normalizedDomain.length <= (method === 'dns' ? 241 : 253);
  const oauthDomainError = alreadyVerified ? t('already_verified_message') :
    normalizedDomain && (!validDomain || !isOwnDomain) ? t('invalid_domain_format') : undefined;
  const domainError = alreadyVerified ? t('already_verified_message') :
    normalizedDomain && !validDomain ? t('invalid_domain_format') : undefined;

  const canContinue = !!method && validDomain && !alreadyVerified && (method !== 'oauth' || isOwnDomain) && !checkingSource;
  const continueToBoarding = (event?: ReactMouseEvent<HTMLButtonElement>) => {
    if (!canContinue) return;
    if (isPublic && externalEnabled && selectedSources.length === 0) {
      setSourceError(t('app_info_source_required'));
      return;
    }
    setBoardingError(null);
    goTo(isPublic ? 2 : 3, event);
  };
  const validateBoarding = () => {
    if (!canContinue || (isPublic && externalEnabled && selectedSources.length === 0)) return false;
    if (isPublic && boardingEnabled && !isValidBoardingInput(boardingUrl, normalizedDomain)) {
      setBoardingError(t(boardingUrl.trim() ? 'invalid_boarding_url' : 'boarding_url_required'));
      return false;
    }
    return true;
  };
  const submit = () => {
    if (!validateBoarding()) return;
    const appInfoSources: AppInfoSource[] =
      isPublic && externalEnabled ? normalizeAppInfoSources(selectedSources) : ['manual'];
    const verify = method === 'oauth' ? onVerifyOAuth : onVerifyFile;
    const loginUrl = isPublic && boardingEnabled ? toHttpsUrl(boardingUrl) : undefined;
    const manualInfo = isPublic && !externalEnabled && (appName.trim() || description.trim())
      ? { appName: appName.trim(), description: description.trim() } : undefined;
    if (manualInfo) {
      if (method === 'oauth') onVerifyOAuth(normalizedDomain, isPublic, appInfoSources, loginUrl || undefined, manualInfo);
      else onVerifyFile(normalizedDomain, isPublic, appInfoSources, loginUrl || undefined, method === 'dns' ? 'dns' : 'file', manualInfo);
    } else if (method === 'dns') onVerifyFile(normalizedDomain, isPublic, appInfoSources, loginUrl || undefined, 'dns');
    else if (loginUrl) verify(normalizedDomain, isPublic, appInfoSources, loginUrl);
    else verify(normalizedDomain, isPublic, appInfoSources);
  };

  const verificationString = `atpassport-verification: ${did}`;
  const stepLabels = [t('step_verify'), t('step_app_info'), t('boarding_section')];

  const canSelectStep = (index: number) => {
    if (loading) return false;
    if (index === 2) return isPublic;
    return index < active;
  };

  const handleSelectStep = (index: number, event?: ReactMouseEvent<HTMLButtonElement>) => {
    if (loading || index === active || !canSelectStep(index)) return;
    goTo(index, event);
  };

  const isStep0Valid = Boolean(method) && validDomain && !alreadyVerified && (method !== 'oauth' || isOwnDomain);
  const isStep1Valid = !isPublic || !externalEnabled || selectedSources.length > 0;
  const stepStates: StepState[] = [
    active === 0
      ? 'current'
      : active > 0 && isStep0Valid
        ? 'completed'
        : 'upcoming',
    active === 1
      ? 'current'
      : active > 1 && isStep0Valid && visitedAppInfo && isStep1Valid
        ? 'completed'
        : 'upcoming',
    !isPublic
      ? 'skipped'
      : active === 2
        ? 'current'
        : active > 2 && isPublic && isStep0Valid && isStep1Valid
          ? 'completed'
          : 'upcoming',
  ];

  const methodOptions: Array<{
    key: Method;
    label: string;
    description: string;
    Icon: typeof IconCircleCheck;
  }> = [
    {
      key: 'oauth',
      label: t('method_oauth'),
      description: t('oauth_description'),
      Icon: IconCircleCheck,
    },
    {
      key: 'file',
      label: t('method_file'),
      description: t('file_description'),
      Icon: IconFileCheck,
    },
    {
      key: 'dns',
      label: t('method_dns'),
      description: t('dns_description'),
      Icon: IconServer,
    },
  ];

  const reviewRows: Array<[string, string]> = [
    [t('step_verify'), normalizedDomain],
    [t('method_label'), method ? t(`method_${method}`) : ''],
    ...(method === 'dns'
      ? [
          [t('dns_record_name'), `_atpassport.${normalizedDomain}`],
          [t('dns_record_value'), `"did=${did}"`],
        ] as Array<[string, string]>
      : []),
    ...(method === 'file'
      ? [[t('file_content_label'), verificationString] as [string, string]]
      : []),
    [t('directory_listing_section'), t(isPublic ? 'public' : 'private')],
    ...(isPublic
      ? [[t('step_app_info'), externalEnabled
          ? selectedSources.map(source => source === 'atstore' ? 'at-store' : t('source_tokimeki')).join(', ')
          : t('manual_entry')] as [string, string]]
      : []),
    ...(isPublic && !externalEnabled
      ? [
          [t('app_name_label'), appName || normalizedDomain] as [string, string],
          ...(description ? [[t('description_label'), description] as [string, string]] : []),
        ]
      : []),
    [t('boarding_section'), isPublic && boardingEnabled ? toHttpsUrl(boardingUrl) : t('boarding_not_configured')],
  ];

  const connectorClass = (stepIndex: number, orientation: 'horizontal' | 'vertical') => {
    if (stepIndex === 1 && stepStates[2] === 'skipped') {
      return orientation === 'horizontal'
        ? 'border-t-2 border-dashed border-border bg-transparent'
        : 'border-l-2 border-dashed border-border bg-transparent';
    }
    const completedConnector = stepIndex === 0
      ? stepStates[0] === 'completed'
      : stepStates[1] === 'completed' && stepStates[2] !== 'skipped';
    return completedConnector ? 'bg-primary' : 'bg-border';
  };

  return (
    <div
      className="@container flex min-w-0 flex-col gap-6"
      onPointerDownCapture={handleRootPointerDownCapture}
      onKeyDownCapture={handleRootKeyDownCapture}
    >
      <TooltipProvider delayDuration={0}>
        <ol className="m-0 grid list-none grid-cols-1 gap-2 border-b border-border pb-5 p-0 @md:grid-cols-3 @md:gap-0">
          {stepLabels.map((label, index) => {
            const stepState = stepStates[index];
            const isCurrent = active === index;
            const isCompleted = stepState === 'completed';
            const isSkipped = stepState === 'skipped';
            const isDisabled = Boolean(loading) || !(isCurrent || canSelectStep(index));
            const selectable = isCurrent || canSelectStep(index);
            return (
              <li key={label} className="relative m-0 min-w-0 list-none p-0">
                <Button
                  type="button"
                  variant="ghost"
                  aria-current={isCurrent ? 'step' : undefined}
                  disabled={loading || !selectable}
                  data-step-state={stepState}
                  onClick={(event) => handleSelectStep(index, event)}
                  className={cn(
                    'group relative box-border flex h-auto min-h-11 w-full items-center justify-start gap-3 rounded-lg bg-transparent px-3 py-2 text-left text-sm font-medium whitespace-normal text-foreground @md:flex-col @md:items-center @md:justify-start @md:gap-2 @md:px-2 @md:py-1.5 @md:text-center',
                    loading ? 'disabled:opacity-60' : 'disabled:opacity-100',
                    isCurrent && 'bg-primary/5 @md:bg-transparent',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'inline-flex size-7 shrink-0 items-center justify-center rounded-full @md:size-8',
                      isCompleted
                        ? 'border border-primary bg-primary text-primary-foreground'
                        : isCurrent
                          ? 'border-2 border-primary bg-primary/10 font-mono text-xs font-bold tabular-nums text-primary ring-4 ring-primary/15'
                          : isSkipped
                            ? 'border border-dashed border-border bg-muted/50 text-muted-foreground'
                            : cn(
                                'border border-border font-mono text-xs font-medium tabular-nums text-muted-foreground',
                                isDisabled ? 'bg-muted/40' : 'bg-background',
                              ),
                    )}
                  >
                    {isCompleted ? (
                      <IconCheck size={15} strokeWidth={2.25} aria-hidden="true" />
                    ) : isSkipped ? (
                      <IconMinus size={14} strokeWidth={2} aria-hidden="true" />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span
                    className={cn(
                      'min-w-0 text-sm leading-snug break-words [overflow-wrap:anywhere]',
                      isCompleted
                        ? 'font-medium text-foreground'
                        : isCurrent
                          ? 'font-semibold text-primary'
                          : isSkipped
                            ? 'font-normal text-muted-foreground'
                            : cn(
                                'font-medium text-muted-foreground',
                                !isDisabled && 'group-hover:text-foreground',
                              ),
                    )}
                  >
                    {label}
                  </span>
                </Button>
                {index < stepLabels.length - 1 && (
                  <>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'pointer-events-none absolute top-[1.375rem] left-[calc(50%+1.375rem)] right-[calc(-50%+1.375rem)] hidden h-[2px] @md:block',
                        connectorClass(index, 'horizontal'),
                      )}
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        'pointer-events-none absolute top-10 bottom-[-0.5rem] left-[1.625rem] w-[2px] @md:hidden',
                        connectorClass(index, 'vertical'),
                      )}
                    />
                  </>
                )}
              </li>
            );
          })}
        </ol>

        {active === 0 && (
          <section aria-labelledby={stepIds[0]} className="flex min-w-0 flex-col gap-5">
            <h3
              id={stepIds[0]}
              ref={(node) => { stepHeadingRefs.current[0] = node; }}
              tabIndex={-1}
              data-focus-ring={visibleFocusStep === 0 ? 'visible' : undefined}
              onBlur={() => setVisibleFocusStep(null)}
              className={STEP_HEADING_CLASS}
            >
              {t('step_verify')}
            </h3>

            <div className="grid grid-cols-1 gap-3 @md:grid-cols-3">
              {methodOptions.map(({ key, label, description, Icon }) => {
                const selected = method === key;
                const disabled = loading || (key === 'oauth' && !handle);
                return (
                  <Button
                    key={key}
                    type="button"
                    variant="outline"
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() => handleSelectMethod(key)}
                    className={cn(
                      'box-border flex h-auto min-h-32 w-full flex-col items-center justify-center gap-2 rounded-lg border bg-card px-4 py-4 text-center text-sm font-medium whitespace-normal text-foreground',
                      selected ? 'border-primary bg-primary/5' : 'border-input',
                    )}
                  >
                    <Icon
                      size={32}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className={cn(
                        'shrink-0',
                        key === 'oauth'
                          ? (handle ? 'text-primary' : 'text-muted-foreground')
                          : key === 'file' ? 'text-warning' : 'text-primary',
                      )}
                    />
                    <span className="flex items-center gap-1.5 font-semibold">
                      {label}
                      {selected && <IconCheck size={16} strokeWidth={1.75} aria-hidden="true" />}
                    </span>
                    <span className="text-xs leading-relaxed font-normal text-muted-foreground">
                      {description}
                    </span>
                  </Button>
                );
              })}
            </div>

            {method && (method !== 'oauth' ? (
              <>
                <div className="flex min-w-0 flex-col gap-2">
                  <Label htmlFor={domainInputId}>{t('domain_to_verify')}</Label>
                  <Input
                    id={domainInputId}
                    placeholder={t('domain_placeholder')}
                    value={domain}
                    disabled={loading}
                    required
                    aria-invalid={domainError ? true : undefined}
                    aria-describedby={domainError ? domainErrorId : undefined}
                    onChange={(event) => { resetSources(); setDomain(event.currentTarget.value); }}
                  />
                  {domainError && (
                    <p id={domainErrorId} role="alert" className={FIELD_ERROR_CLASS}>
                      {domainError}
                    </p>
                  )}
                </div>

                {method === 'dns' ? (
                  <div className="flex min-w-0 flex-col gap-3">
                    <p className="m-0 text-sm">{t('dns_verify_instruction')}</p>
                    {[
                      { id: dnsNameInputId, label: t('dns_record_name'), value: `_atpassport.${normalizedDomain || 'example.com'}` },
                      { id: dnsValueInputId, label: t('dns_record_value'), value: `"did=${did}"` },
                    ].map(({ id, label, value }) => (
                      <div key={id} className="flex min-w-0 flex-col gap-2">
                        <Label htmlFor={id}>{label}</Label>
                        <div className="flex min-w-0 items-stretch">
                          <Input
                            id={id}
                            value={value}
                            readOnly
                            className="min-w-0 flex-1 rounded-r-none bg-muted/50 font-mono text-xs sm:text-xs"
                          />
                          <VerificationCopyButton value={value} label={label} className="rounded-l-none" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    <Alert variant="info" role="note">
                      <IconInfoCircle size={16} strokeWidth={1.75} aria-hidden="true" />
                      <p className="m-0 text-sm leading-relaxed">{t('file_verify_instruction')}</p>
                    </Alert>

                    <div className="flex min-w-0 flex-col gap-2">
                      <p className="m-0 text-sm font-semibold">{t('file_content_label')}</p>
                      <div className="flex min-w-0 items-stretch">
                        <pre className="m-0 min-w-0 flex-1 rounded-l-md border border-r-0 border-input bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                          <code>{verificationString}</code>
                        </pre>
                        <VerificationCopyButton
                          value={verificationString}
                          label={t('file_content_label')}
                          className="h-auto min-h-9 rounded-l-none"
                        />
                      </div>
                    </div>
                  </>
                )}
              </>
            ) : (
              <div className="flex min-w-0 flex-col gap-2">
                <Label htmlFor={domainInputId}>{t('domain_to_verify')}</Label>
                <Input
                  id={domainInputId}
                  value={domain}
                  disabled={loading}
                  required
                  aria-invalid={oauthDomainError ? true : undefined}
                  aria-describedby={[oauthDescriptionId, oauthDomainError ? domainErrorId : undefined].filter(Boolean).join(' ') || undefined}
                  onChange={(event) => { resetSources(); setDomain(event.currentTarget.value); }}
                />
                <p id={oauthDescriptionId} className="m-0 text-sm leading-relaxed text-muted-foreground">
                  {t('oauth_verify_intro', { handle: handle || '' })}
                </p>
                {oauthDomainError && (
                  <p id={domainErrorId} role="alert" className={FIELD_ERROR_CLASS}>
                    {oauthDomainError}
                  </p>
                )}
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" onClick={(event) => goTo(1, event)} disabled={loading || !canContinue}>
                {t('next_step')}
              </Button>
            </div>
          </section>
        )}

        {active === 1 && (
          <section aria-labelledby={stepIds[1]} className="flex min-w-0 flex-col gap-5">
            <h3
              id={stepIds[1]}
              ref={(node) => { stepHeadingRefs.current[1] = node; }}
              tabIndex={-1}
              data-focus-ring={visibleFocusStep === 1 ? 'visible' : undefined}
              onBlur={() => setVisibleFocusStep(null)}
              className={STEP_HEADING_CLASS}
            >
              {t('step_app_info')}
            </h3>

            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <div className="relative flex min-w-0 items-center ps-3.5">
                <Switch
                  id={listSwitchId}
                  checked={isPublic}
                  disabled={loading}
                  aria-labelledby={listSwitchLabelId}
                  className="relative z-10 shrink-0"
                  onCheckedChange={(checked) => {
                    setIsPublic(checked);
                    if (!checked) {
                      resetSources();
                      setBoardingEnabled(false);
                      setBoardingUrl('');
                      setBoardingError(null);
                    }
                  }}
                />
                <Label
                  id={listSwitchLabelId}
                  htmlFor={listSwitchId}
                  className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center py-2.5 pe-3.5 ps-3 text-sm font-medium leading-[1.5] text-foreground [overflow-wrap:anywhere] before:absolute before:inset-0 before:content-[''] peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
                >
                  {t('list_in_directory')}
                </Label>
              </div>
            </div>

            {isPublic && (
              <AppInfoSourceSelector
                key={method + ':' + domain}
                domain={normalizedDomain}
                method={method ?? 'file'}
                externalEnabled={externalEnabled}
                selectedSources={selectedSources}
                disabled={loading || (method === 'oauth' && (!isOwnDomain || !validDomain || alreadyVerified))}
                validationError={sourceError}
                onExternalEnabledChange={(enabled) => {
                  setExternalEnabled(enabled);
                  setSourceError(null);
                }}
                onSelectedSourcesChange={(sources) => {
                  setSelectedSources(sources);
                  if (sources.length > 0) setSourceError(null);
                }}
                onChecking={setCheckingSource}
              />
            )}

            {isPublic && !externalEnabled && (
              <>
                <div className="flex min-w-0 flex-col gap-2">
                  <Label htmlFor={appNameInputId}>{t('app_name_label')}</Label>
                  <Input
                    id={appNameInputId}
                    placeholder={t('app_name_placeholder')}
                    maxLength={MAX_APP_NAME_LENGTH}
                    value={appName}
                    disabled={loading}
                    onChange={event => setAppName(event.currentTarget.value)}
                  />
                </div>
                <div className="flex min-w-0 flex-col gap-2">
                  <Label htmlFor={descriptionInputId}>{t('description_label')}</Label>
                  <Textarea
                    id={descriptionInputId}
                    placeholder={t('description_placeholder')}
                    maxLength={MAX_DESCRIPTION_LENGTH}
                    value={description}
                    disabled={loading}
                    onChange={event => setDescription(event.currentTarget.value)}
                  />
                </div>
              </>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="ghost" disabled={loading} onClick={(event) => goTo(0, event)}>
                {t('go_back')}
              </Button>
              <Button type="button" onClick={(event) => continueToBoarding(event)} disabled={loading || !canContinue}>
                {t('next_step')}
              </Button>
            </div>
          </section>
        )}

        {active === 2 && (
          <section aria-labelledby={stepIds[2]} className="flex min-w-0 flex-col gap-5">
            <h3
              id={stepIds[2]}
              ref={(node) => { stepHeadingRefs.current[2] = node; }}
              tabIndex={-1}
              data-focus-ring={visibleFocusStep === 2 ? 'visible' : undefined}
              onBlur={() => setVisibleFocusStep(null)}
              className={STEP_HEADING_CLASS}
            >
              {t('boarding_section')}
            </h3>

            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <div className="relative flex min-w-0 items-center ps-3.5">
                <Switch
                  id={boardingSwitchId}
                  checked={boardingEnabled}
                  disabled={loading}
                  aria-labelledby={boardingSwitchLabelId}
                  className="relative z-10 shrink-0"
                  onCheckedChange={(checked) => {
                    setBoardingEnabled(checked);
                    setBoardingError(null);
                  }}
                />
                <Label
                  id={boardingSwitchLabelId}
                  htmlFor={boardingSwitchId}
                  className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center py-2.5 pe-3.5 ps-3 text-sm font-medium leading-[1.5] text-foreground [overflow-wrap:anywhere] before:absolute before:inset-0 before:content-[''] peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
                >
                  {t('boarding_enable_toggle')}
                </Label>
              </div>
            </div>

            {boardingEnabled && (
              <PortalHttpsField
                ref={boardingInputRef}
                id={boardingUrlInputId}
                label={t('boarding_url_label')}
                description={t('boarding_url_description')}
                placeholder="example.com/callback"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                disabled={loading}
                value={boardingUrl}
                error={boardingError}
                onChange={(event) => {
                  setBoardingUrl(stripHttpsPrefix(event.currentTarget.value));
                  setBoardingError(null);
                }}
              />
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="ghost" disabled={loading} onClick={(event) => goTo(1, event)}>
                {t('go_back')}
              </Button>
              <Button
                type="button"
                onClick={(event) => {
                  if (validateBoarding()) goTo(3, event);
                  else boardingInputRef.current?.focus({ preventScroll: true });
                }}
                disabled={loading || !canContinue}
              >
                {t('next_step')}
              </Button>
            </div>
          </section>
        )}

        {active === 3 && (
          <section aria-labelledby={reviewHeadingId} className="flex min-w-0 flex-col gap-5">
            <h3
              id={reviewHeadingId}
              ref={reviewHeadingRef}
              tabIndex={-1}
              data-focus-ring={visibleFocusStep === 3 ? 'visible' : undefined}
              onBlur={() => setVisibleFocusStep(null)}
              className={STEP_HEADING_CLASS}
            >
              {t('registration_review')}
            </h3>

            <div className="rounded-xl border bg-card p-4 text-card-foreground">
              <dl className="m-0 grid gap-3">
                {reviewRows.map(([label, value]) => (
                  <div key={label} className="m-0 grid min-w-0 gap-1">
                    <dt className="m-0 text-sm text-muted-foreground">{label}</dt>
                    <dd className="m-0 min-w-0 font-medium [overflow-wrap:anywhere]">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="ghost" disabled={loading} onClick={(event) => goTo(isPublic ? 2 : 1, event)}>
                {t('go_back')}
              </Button>
              <Button type="button" onClick={submit} disabled={loading || !canContinue} aria-busy={loading || undefined}>
                {loading && (
                  <IconLoader2
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="animate-spin motion-reduce:animate-none"
                  />
                )}
                {t('register_app')}
              </Button>
            </div>
          </section>
        )}
      </TooltipProvider>
    </div>
  );
}
