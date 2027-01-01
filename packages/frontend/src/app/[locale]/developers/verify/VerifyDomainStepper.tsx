'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from 'cn';
import {
  IconCheck,
  IconCircleCheck,
  IconFileCheck,
  IconInfoCircle,
  IconLoader2,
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
  'm-0 min-w-0 rounded-sm font-heading text-lg leading-[1.35] font-bold [overflow-wrap:anywhere] focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background';

const FIELD_ERROR_CLASS = 'm-0 text-sm leading-relaxed text-destructive-subtle-foreground';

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

  const stepHeadingRefs = useRef<Array<HTMLHeadingElement | null>>([null, null, null]);
  const reviewHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const boardingInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFocusRef = useRef<number | null>(null);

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
    const target = pendingFocusRef.current;
    if (target === null) return;
    pendingFocusRef.current = null;
    const heading = target === 3
      ? reviewHeadingRef.current
      : stepHeadingRefs.current[target] ?? null;
    heading?.focus({ preventScroll: true });
  }, [active]);

  const goTo = (target: number) => {
    if (target === active) return;
    pendingFocusRef.current = target;
    setActive(target);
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
  const continueToBoarding = () => {
    if (!canContinue) return;
    if (isPublic && externalEnabled && selectedSources.length === 0) {
      setSourceError(t('app_info_source_required'));
      return;
    }
    setBoardingError(null);
    goTo(isPublic ? 2 : 3);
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

  const handleSelectStep = (index: number) => {
    if (loading || index === active || !canSelectStep(index)) return;
    goTo(index);
  };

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

  return (
    <div className="@container flex min-w-0 flex-col gap-6">
      <TooltipProvider delayDuration={0}>
        <ol className="m-0 grid list-none grid-cols-1 gap-3 p-0 @md:grid-cols-3">
          {stepLabels.map((label, index) => {
            const isCurrent = active === index;
            const completed = index === 2 ? isPublic && active > 2 : index < active;
            const selectable = isCurrent || canSelectStep(index);
            return (
              <li key={label} className="m-0 min-w-0 list-none p-0">
                <Button
                  type="button"
                  variant="outline"
                  aria-current={isCurrent ? 'step' : undefined}
                  disabled={loading || !selectable}
                  onClick={() => handleSelectStep(index)}
                  className={cn(
                    'box-border flex h-auto min-h-11 w-full items-center justify-start gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-left text-sm font-medium whitespace-normal text-foreground',
                    isCurrent ? 'border-primary bg-primary/5 font-semibold' : 'border-input',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'inline-flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                      completed
                        ? 'border-primary bg-primary text-primary-foreground'
                        : isCurrent
                          ? 'border-primary text-primary'
                          : 'border-input text-muted-foreground',
                    )}
                  >
                    {completed
                      ? <IconCheck size={16} strokeWidth={1.75} aria-hidden="true" />
                      : index + 1}
                  </span>
                  <span className="min-w-0 leading-snug break-words [overflow-wrap:anywhere]">{label}</span>
                </Button>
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
              <Button type="button" onClick={() => goTo(1)} disabled={loading || !canContinue}>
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
              className={STEP_HEADING_CLASS}
            >
              {t('step_app_info')}
            </h3>

            <div className="flex min-w-0 items-center gap-2">
              <Switch
                id={listSwitchId}
                checked={isPublic}
                disabled={loading}
                aria-labelledby={listSwitchLabelId}
                className="shrink-0"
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
                className="min-w-0 cursor-pointer text-sm font-medium leading-[1.5] [overflow-wrap:anywhere]"
              >
                {t('list_in_directory')}
              </Label>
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
              <Button type="button" variant="ghost" disabled={loading} onClick={() => goTo(0)}>
                {t('go_back')}
              </Button>
              <Button type="button" onClick={continueToBoarding} disabled={loading || !canContinue}>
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
              className={STEP_HEADING_CLASS}
            >
              {t('boarding_section')}
            </h3>

            <div className="flex min-w-0 items-center gap-2">
              <Switch
                id={boardingSwitchId}
                checked={boardingEnabled}
                disabled={loading}
                aria-labelledby={boardingSwitchLabelId}
                className="shrink-0"
                onCheckedChange={(checked) => {
                  setBoardingEnabled(checked);
                  setBoardingError(null);
                }}
              />
              <Label
                id={boardingSwitchLabelId}
                htmlFor={boardingSwitchId}
                className="min-w-0 cursor-pointer text-sm font-medium leading-[1.5] [overflow-wrap:anywhere]"
              >
                {t('boarding_enable_toggle')}
              </Label>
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
              <Button type="button" variant="ghost" disabled={loading} onClick={() => goTo(1)}>
                {t('go_back')}
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (validateBoarding()) goTo(3);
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
              <Button type="button" variant="ghost" disabled={loading} onClick={() => goTo(isPublic ? 2 : 1)}>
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
