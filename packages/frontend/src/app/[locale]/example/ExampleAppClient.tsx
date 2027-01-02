'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  IconAlertTriangle,
  IconPlus,
  IconRefresh,
  IconSettings,
  IconTrash,
  IconUserCircle,
  IconUserPlus,
} from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useRouter, usePathname } from 'next/navigation';
import { AtPassport, AtPassportError, requestHandleAssist, setAtpstateCookie } from '@atpassport/client/core';
import { AtPassportButton, AtPassportIcon, AtPassportUI } from '@atpassport/client/ui';
import { cn } from 'cn';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { atpstateCookieOptions } from '@/lib/atpstate-cookie';
import { PAGE_CONTAINER_DEFAULT, PAGE_FOCUSED_CARD } from '@/lib/page-layout';

interface AuthResult {
  username: string | null;
  did: string | null;
  pdsUrl: string | null;
  atpstate?: string | null;
  customParams: Record<string, string>;
}

type SupportedLang = 'en' | 'ja' | 'pt' | 'de' | 'fr' | 'es';
type TabValue = 'auth' | 'add';

interface ExampleAppClientProps {
  locale: string;
  initialResult?: AuthResult | null;
  /** AtPassportError code from parsing the callback, if it failed. */
  initialError?: string | null;
}

interface CustomParamRow {
  id: number;
  key: string;
  value: string;
}

type FocusRequest =
  | { tab: TabValue; rowId: number }
  | { tab: TabValue; target: 'add-button' | 'tab' };

const emptySubscribe = () => () => {};
const DEFAULT_CUSTOM_PARAMS = { sample: 'hello' } as const;

const FOCUS_RING =
  'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

const INPUT_CLASS = FOCUS_RING;

const TAB_TRIGGER_CLASS = cn(
  'h-auto min-h-8 min-w-0 whitespace-normal text-center leading-tight transition-colors motion-reduce:transition-none',
  'focus-visible:z-10',
  FOCUS_RING,
  // Replace the primitive's 1px/ring-colored outline so the shared ring wins,
  // while keeping a visible outline in forced-colors mode.
  'focus-visible:outline-2 focus-visible:outline-transparent',
  'forced-colors:focus-visible:[--tw-outline-style:solid]',
  'data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:font-semibold',
  'dark:data-[state=active]:bg-background dark:data-[state=active]:border-transparent',
  'group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none',
  'forced-colors:data-[state=active]:border-[Highlight]',
);

const TAB_PANEL_CLASS = cn('min-w-0 rounded-xl', FOCUS_RING);

const RESULT_ROW_HEAD_CLASS =
  'h-auto w-1/3 whitespace-normal py-2 align-top font-semibold [overflow-wrap:anywhere]';
const RESULT_COL_HEAD_CLASS =
  'h-auto whitespace-normal py-2 align-top [overflow-wrap:anywhere]';
const RESULT_CELL_CLASS = 'whitespace-normal py-2 align-top [overflow-wrap:anywhere]';

function toSameOriginPath(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const isAllowedProtocol =
      parsed.protocol === 'https:' ||
      (window.location.hostname === 'localhost' && parsed.protocol === 'http:');
    if (!isAllowedProtocol || parsed.origin !== window.location.origin) {
      return null;
    }
    const relativePath = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    return relativePath.startsWith('/') && !relativePath.startsWith('//')
      ? relativePath
      : null;
  } catch {
    return null;
  }
}

function DividerLabel({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
      <span aria-hidden="true" className="w-full border-t border-border" />
      <span
        id={id}
        className="min-w-0 text-center text-xs leading-snug text-muted-foreground [overflow-wrap:anywhere]"
      >
        {children}
      </span>
      <span aria-hidden="true" className="w-full border-t border-border" />
    </div>
  );
}

function CustomParamsEditor({
  idPrefix,
  params,
  onAdd,
  onRemove,
  onUpdate,
}: {
  idPrefix: string;
  params: CustomParamRow[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  onUpdate: (index: number, field: 'key' | 'value', value: string) => void;
}) {
  const t = useTranslations('Example');

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 items-center gap-2">
        <IconSettings
          size={16}
          strokeWidth={1.75}
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
        <h3 className="min-w-0 text-base font-semibold [overflow-wrap:anywhere]">
          {t('custom_params')}
        </h3>
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        {params.map((param, index) => {
          const keyId = `${idPrefix}-param-key-${param.id}`;
          const valueId = `${idPrefix}-param-value-${param.id}`;
          return (
            <div
              key={param.id}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
            >
              <div className="col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-1">
                <Label htmlFor={keyId} className="sr-only">
                  {t('param_key')}
                </Label>
                <Input
                  id={keyId}
                  placeholder={t('param_key')}
                  value={param.key}
                  onChange={(event) => onUpdate(index, 'key', event.currentTarget.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor={valueId} className="sr-only">
                  {t('param_value')}
                </Label>
                <Input
                  id={valueId}
                  placeholder={t('param_value')}
                  value={param.value}
                  onChange={(event) => onUpdate(index, 'value', event.currentTarget.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <Button
                variant="destructive"
                size="icon"
                type="button"
                aria-label={t('remove_param')}
                onClick={() => onRemove(index)}
                className="shrink-0"
              >
                <IconTrash size={18} strokeWidth={1.75} aria-hidden="true" className="size-[18px]" />
              </Button>
            </div>
          );
        })}
      </div>

      <Button
        id={`${idPrefix}-add-param`}
        variant="ghost"
        size="sm"
        type="button"
        onClick={onAdd}
        className="h-auto min-h-8 w-fit max-w-full whitespace-normal leading-tight"
      >
        <IconPlus size={18} strokeWidth={1.75} aria-hidden="true" className="size-[18px] shrink-0" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{t('add_param')}</span>
      </Button>
    </div>
  );
}

export function ExampleAppClient({ locale, initialResult, initialError = null }: ExampleAppClientProps) {
  const t = useTranslations('Example');
  const router = useRouter();
  const pathname = usePathname();

  const pageTitleId = useId();
  const fedcmInputId = useId();
  const fedcmDescriptionId = `${fedcmInputId}-description`;
  const registerInputId = useId();
  const redirectLabelId = useId();
  const sdkLabelId = useId();
  const sdkNoteId = useId();
  const authParamsIdPrefix = useId();
  const addParamsIdPrefix = useId();
  const resultTitleId = useId();
  const returnedParamsId = useId();

  const [activeTab, setActiveTab] = useState<TabValue>('auth');
  const [customParams, setCustomParams] = useState<CustomParamRow[]>([
    { id: 0, key: 'sample', value: 'hello' },
  ]);

  const [suggestHandle, setSuggestHandle] = useState('');
  const [assistedHandle, setAssistedHandle] = useState('');
  const assistedHandleRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<AuthResult | null>(initialResult || null);
  const [boardingError, setBoardingError] = useState<string | null>(null);
  const startCheckedRef = useRef(false);
  const nextRowIdRef = useRef(1);
  const focusRequestRef = useRef<FocusRequest | null>(null);
  const authTabRef = useRef<HTMLButtonElement>(null);
  const addTabRef = useRef<HTMLButtonElement>(null);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const callbackError = boardingError ?? initialError;

  const demoPassport = useMemo(() => {
    if (!mounted) return null;
    return new AtPassport({
      callbackUrl: window.location.origin + pathname,
      baseUrl: window.location.origin,
      lang: locale as SupportedLang,
      fedcm: true,
      cookie: atpstateCookieOptions(window.location.protocol),
    });
  }, [mounted, locale, pathname]);

  useEffect(() => {
    if (!demoPassport || result || initialError || startCheckedRef.current) return;
    startCheckedRef.current = true;
    try {
      demoPassport.startIfRequested({ customParams: { ...DEFAULT_CUSTOM_PARAMS } });
    } catch (err) {
      if (err instanceof AtPassportError) {
        const code = err.code;
        queueMicrotask(() => setBoardingError(code));
      }
    }
  }, [demoPassport, result, initialError]);

  useLayoutEffect(() => {
    const request = focusRequestRef.current;
    if (!request) return;
    focusRequestRef.current = null;
    // Discard requests whose source panel is no longer selected.
    if (request.tab !== activeTab) return;

    const idPrefix = request.tab === 'auth' ? authParamsIdPrefix : addParamsIdPrefix;
    if ('target' in request) {
      if (request.target === 'tab') {
        (request.tab === 'auth' ? authTabRef : addTabRef).current?.focus();
        return;
      }
      document.getElementById(`${idPrefix}-add-param`)?.focus();
      return;
    }

    document.getElementById(`${idPrefix}-param-key-${request.rowId}`)?.focus();
  }, [activeTab, customParams, result, authParamsIdPrefix, addParamsIdPrefix]);

  const handleTabChange = (value: string) => {
    if (value === 'auth' || value === 'add') {
      setActiveTab(value);
    }
  };

  const addParam = (tab: TabValue) => {
    const rowId = nextRowIdRef.current;
    nextRowIdRef.current += 1;
    focusRequestRef.current = { tab, rowId };
    setCustomParams((prev) => [...prev, { id: rowId, key: '', value: '' }]);
  };

  const removeParam = (tab: TabValue, index: number) => {
    const nextRow = customParams[index + 1];
    const previousRow = customParams[index - 1];
    const targetRow = nextRow ?? previousRow;
    focusRequestRef.current = targetRow
      ? { tab, rowId: targetRow.id }
      : { tab, target: 'add-button' };
    setCustomParams((prev) => prev.filter((_, i) => i !== index));
  };

  const updateParam = (index: number, field: 'key' | 'value', val: string) => {
    setCustomParams((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: val } : row)),
    );
  };

  const getParamsObj = () => {
    const paramsObj: Record<string, string> = {};
    customParams.forEach(p => {
      if (p.key.trim()) paramsObj[p.key.trim()] = p.value;
    });
    return paramsObj;
  };

  const handleLogin = () => {
    const atp = new AtPassport({
      callbackUrl: window.location.origin + window.location.pathname,
      baseUrl: window.location.origin,
      lang: locale as SupportedLang
    });
    const { url, atpstate } = atp.generateAuthUrl(getParamsObj());
    setAtpstateCookie(atpstate, atpstateCookieOptions(window.location.protocol));
    const nextPath = toSameOriginPath(url);
    if (nextPath) {
      router.push(nextPath);
    } else {
      console.error('Invalid redirect URL (same-origin HTTPS required):', url);
    }
  };

  const handleInputAssist = async () => {
    const isLocal = window.location.hostname === 'localhost';
    const assistResult = await requestHandleAssist({
      targetInput: assistedHandleRef.current ?? undefined,
      configURL: isLocal ? `${window.location.origin}/fedcm/config.json` : undefined,
      fallback: async () => {
        handleLogin();
        return null;
      },
      onError: (error) => console.debug('[Example] FedCM handle assist ended:', error),
    });

    if (assistResult) {
      setAssistedHandle(assistResult.username);
    }
  };

  const handleAdd = () => {
    if (!suggestHandle) return;
    const atp = new AtPassport({
      callbackUrl: window.location.origin + window.location.pathname,
      baseUrl: window.location.origin,
      lang: locale as SupportedLang
    });
    const { url, atpstate } = atp.generateAddUrl(suggestHandle, getParamsObj());
    setAtpstateCookie(atpstate, atpstateCookieOptions(window.location.protocol));
    const nextPath = toSameOriginPath(url);
    if (nextPath) {
      router.push(nextPath);
    } else {
      console.error('Invalid redirect URL (same-origin HTTPS required):', url);
    }
  };

  const handleReset = () => {
    setResult(null);
    setBoardingError(null);
    router.replace(pathname);
  };

  const handleRetry = () => {
    focusRequestRef.current = { tab: 'auth', target: 'tab' };
    setActiveTab('auth');
    handleReset();
  };

  const uiTexts = AtPassportUI[locale as SupportedLang] || AtPassportUI.en;

  const isCancelled = callbackError === 'access_denied';
  const callbackAlert = callbackError ? (
    <Alert
      role={undefined}
      variant={isCancelled ? 'default' : 'destructive'}
      data-testid="example-callback-error"
      className="mb-6"
    >
      <IconAlertTriangle
        size={16}
        strokeWidth={1.75}
        aria-hidden="true"
        className="size-4"
      />
      <AlertTitle className="line-clamp-none">
        {isCancelled ? t('cancelled_title') : t('callback_error_title')}
      </AlertTitle>
      <AlertDescription className="min-w-0 [overflow-wrap:anywhere]">
        <p>{isCancelled ? t('cancelled_message') : t('callback_error_message')}</p>
        <p className="font-mono text-xs">code: {callbackError}</p>
      </AlertDescription>
    </Alert>
  ) : null;

  return (
    <div className={PAGE_CONTAINER_DEFAULT}>
      <div className={cn(PAGE_FOCUSED_CARD, 'flex flex-col gap-6')}>
        <header className="flex min-w-0 flex-col gap-2">
          <h1
            id={pageTitleId}
            className="font-heading text-[clamp(1.75rem,4.6vw,3rem)] leading-[1.3] font-bold"
          >
            {t('title')}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{t('description')}</p>
        </header>

        {!result ? (
          <div className="min-w-0">
            <div role="status" aria-live="polite" aria-atomic="true">
              {callbackError && isCancelled ? callbackAlert : null}
            </div>
            <div role="alert" aria-live="assertive" aria-atomic="true">
              {callbackError && !isCancelled ? callbackAlert : null}
            </div>

            <Tabs
              value={activeTab}
              onValueChange={handleTabChange}
              activationMode="automatic"
              className="gap-4"
            >
              <TabsList
                aria-labelledby={pageTitleId}
                loop
                className="grid w-full grid-cols-2 items-stretch gap-1 bg-muted p-1 group-data-[orientation=horizontal]/tabs:h-auto"
              >
                <TabsTrigger ref={authTabRef} value="auth" className={TAB_TRIGGER_CLASS}>
                  <IconUserCircle size={16} strokeWidth={1.75} aria-hidden="true" className="size-4" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{t('tab_auth')}</span>
                </TabsTrigger>
                <TabsTrigger ref={addTabRef} value="add" className={TAB_TRIGGER_CLASS}>
                  <IconUserPlus size={16} strokeWidth={1.75} aria-hidden="true" className="size-4" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{t('tab_add')}</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent
                value="auth"
                forceMount
                hidden={activeTab !== 'auth'}
                className={TAB_PANEL_CLASS}
              >
                <Card className="min-w-0 border-border py-4 sm:py-6">
                  <CardHeader className="min-w-0 px-4 sm:px-6">
                    <h2 className="font-heading text-2xl font-bold leading-[1.4]">
                      {t('auth_flow_title')}
                    </h2>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {t('auth_flow_description')}
                    </p>
                  </CardHeader>
                  <CardContent className="min-w-0 px-4 sm:px-6">
                    <div className="flex min-w-0 flex-col gap-6">
                      <div className="flex min-w-0 flex-col gap-4">
                        <div className="flex min-w-0 flex-col gap-2">
                          <Label htmlFor={fedcmInputId} className="leading-snug">
                            {t('fedcm_input_label')}
                          </Label>
                          <Input
                            ref={assistedHandleRef}
                            id={fedcmInputId}
                            placeholder="example.bsky.social"
                            value={assistedHandle}
                            onChange={(event) => setAssistedHandle(event.currentTarget.value)}
                            aria-describedby={fedcmDescriptionId}
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            className={INPUT_CLASS}
                          />
                          <p
                            id={fedcmDescriptionId}
                            className="text-xs leading-relaxed text-muted-foreground"
                          >
                            {t('fedcm_input_description')}
                          </p>
                        </div>

                        <Button
                          variant="secondary"
                          size="lg"
                          type="button"
                          onClick={handleInputAssist}
                          className="h-auto min-h-10 w-full whitespace-normal py-2 leading-tight"
                        >
                          <AtPassportIcon
                            size={18}
                            aria-hidden="true"
                            className="size-[18px] shrink-0"
                          />
                          <span className="min-w-0">{t('fedcm_input_button')}</span>
                        </Button>

                        <div
                          role="group"
                          aria-labelledby={redirectLabelId}
                          className="flex min-w-0 flex-col gap-4"
                        >
                          <DividerLabel id={redirectLabelId}>{t('redirect_fallback')}</DividerLabel>
                          <Button
                            variant="default"
                            size="lg"
                            type="button"
                            onClick={handleLogin}
                            className="h-auto min-h-10 w-full whitespace-normal py-2 leading-tight"
                          >
                            <AtPassportIcon
                              size={18}
                              aria-hidden="true"
                              className="size-[18px] shrink-0"
                            />
                            <span className="min-w-0">{uiTexts.title}</span>
                          </Button>
                        </div>

                        {demoPassport && (
                          <div
                            role="group"
                            aria-labelledby={sdkLabelId}
                            className="flex min-w-0 flex-col gap-4"
                          >
                            <DividerLabel id={sdkLabelId}>{t('v11_button_label')}</DividerLabel>
                            <AtPassportButton
                              passport={demoPassport}
                              customParams={getParamsObj()}
                              onSelect={(picked) => setAssistedHandle(picked.username)}
                              onError={(err) => {
                                if (err instanceof AtPassportError) {
                                  setBoardingError(err.code);
                                }
                              }}
                              aria-describedby={sdkNoteId}
                              className={cn('w-full min-w-0 whitespace-normal', FOCUS_RING)}
                            />
                            <p
                              id={sdkNoteId}
                              className="text-xs leading-relaxed text-muted-foreground"
                            >
                              {t('boarding_demo_note')}
                            </p>
                          </div>
                        )}
                      </div>

                      <Separator />

                      <CustomParamsEditor
                        idPrefix={authParamsIdPrefix}
                        params={customParams}
                        onAdd={() => addParam('auth')}
                        onRemove={(index) => removeParam('auth', index)}
                        onUpdate={updateParam}
                      />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent
                value="add"
                forceMount
                hidden={activeTab !== 'add'}
                className={TAB_PANEL_CLASS}
              >
                <Card className="min-w-0 border-border py-4 sm:py-6">
                  <CardHeader className="min-w-0 px-4 sm:px-6">
                    <h2 className="font-heading text-2xl font-bold leading-[1.4]">
                      {t('add_flow_title')}
                    </h2>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {t('add_flow_description')}
                    </p>
                  </CardHeader>
                  <CardContent className="min-w-0 px-4 sm:px-6">
                    <div className="flex min-w-0 flex-col gap-6">
                      <div className="flex min-w-0 flex-col gap-4">
                        <div className="flex min-w-0 flex-col gap-2">
                          <Label htmlFor={registerInputId} className="leading-snug">
                            {t('register_handle')}
                          </Label>
                          <Input
                            id={registerInputId}
                            placeholder="example.bsky.social"
                            value={suggestHandle}
                            onChange={(event) => setSuggestHandle(event.currentTarget.value)}
                            className={INPUT_CLASS}
                          />
                        </div>

                        <Button
                          variant="outline"
                          size="lg"
                          type="button"
                          onClick={handleAdd}
                          disabled={!suggestHandle}
                          className="h-auto min-h-10 w-full whitespace-normal py-2 leading-tight"
                        >
                          <span className="min-w-0">{uiTexts.add}</span>
                        </Button>
                      </div>

                      <Separator />

                      <CustomParamsEditor
                        idPrefix={addParamsIdPrefix}
                        params={customParams}
                        onAdd={() => addParam('add')}
                        onRemove={(index) => removeParam('add', index)}
                        onUpdate={updateParam}
                      />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        ) : (
          <Card className="min-w-0 border-border py-4 sm:py-6">
            <CardHeader className="min-w-0 px-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id={resultTitleId}
                  className="font-heading text-2xl font-bold leading-[1.4]"
                >
                  {t('result')}
                </h2>
                <Badge variant="info">{t('callback_received')}</Badge>
              </div>
            </CardHeader>
            <CardContent className="flex min-w-0 flex-col gap-6 px-4 sm:px-6">
              <Separator />

              <div className="flex min-w-0 flex-col gap-6">
                <Table className="w-full table-fixed" aria-labelledby={resultTitleId}>
                  <TableBody>
                    <TableRow>
                      <TableHead scope="row" className={RESULT_ROW_HEAD_CLASS}>
                        username
                      </TableHead>
                      <TableCell className={RESULT_CELL_CLASS}>
                        <span className="font-mono text-sm">{result.username}</span>
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableHead scope="row" className={RESULT_ROW_HEAD_CLASS}>
                        did
                      </TableHead>
                      <TableCell className={RESULT_CELL_CLASS}>
                        <span className="font-mono text-sm">{result.did}</span>
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableHead scope="row" className={RESULT_ROW_HEAD_CLASS}>
                        pdsurl
                      </TableHead>
                      <TableCell className={RESULT_CELL_CLASS}>
                        <span className="font-mono text-sm">{result.pdsUrl}</span>
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableHead scope="row" className={RESULT_ROW_HEAD_CLASS}>
                        atpstate
                      </TableHead>
                      <TableCell className={RESULT_CELL_CLASS}>
                        <span className="font-mono text-sm">{result.atpstate}</span>
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>

                {Object.keys(result.customParams).length > 0 && (
                  <div className="flex min-w-0 flex-col gap-3">
                    <h3 id={returnedParamsId} className="text-base font-semibold">
                      {t('returned_params')}
                    </h3>
                    <Table className="w-full table-fixed" aria-labelledby={returnedParamsId}>
                      <TableHeader>
                        <TableRow>
                          <TableHead
                            scope="col"
                            className={cn(RESULT_COL_HEAD_CLASS, 'w-1/2')}
                          >
                            {t('param_key')}
                          </TableHead>
                          <TableHead scope="col" className={RESULT_COL_HEAD_CLASS}>
                            {t('param_value')}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {Object.entries(result.customParams).map(([k, v]) => (
                          <TableRow key={k}>
                            <TableCell className={cn(RESULT_CELL_CLASS, 'w-1/2 font-medium')}>
                              {k}
                            </TableCell>
                            <TableCell className={RESULT_CELL_CLASS}>
                              <span className="font-mono text-sm">{v}</span>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>

              <Separator />

              <Button
                variant="secondary"
                type="button"
                onClick={handleRetry}
                className="h-auto min-h-9 w-full whitespace-normal py-2 leading-tight"
              >
                <IconRefresh
                  size={18}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="size-[18px] shrink-0"
                />
                <span className="min-w-0">{t('try_another')}</span>
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
