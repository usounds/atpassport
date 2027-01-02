import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Loader2, AlertCircle, Copy, User, CheckCircle, RefreshCw, Plane, Plus } from 'lucide-react';
import { HandleManager, type AccountItem } from '@/lib/HandleManager';
import './popup.css';

interface ErrorState {
  message: string;
  isLogin: boolean;
}

export const Popup = () => {
  const manager = useMemo(() => new HandleManager(), []);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<ErrorState | null>(null);
  const [notice, setNotice] = useState<{ message: string; failed: boolean; copied?: boolean } | null>(null);
  const [reloadTrigger, setReloadTrigger] = useState(0);
  const applying = useRef(false);

  const formatError = (err: unknown): ErrorState => {
    if (!(err instanceof Error)) {
      return { message: String(err), isLogin: false };
    }
    const code = err.message;
    if (code === 'loginRequired') {
      return { message: chrome.i18n.getMessage('loginRequired'), isLogin: true };
    }
    if (code === 'networkError') {
      return {
        message: chrome.i18n.getMessage('networkError') || 'Network error',
        isLogin: false,
      };
    }
    if (code === 'rateLimited') {
      return {
        message: chrome.i18n.getMessage('rateLimited') || 'Too many requests',
        isLogin: false,
      };
    }
    if (code === 'invalidResponse') {
      return {
        message: chrome.i18n.getMessage('invalidResponse') || 'Invalid response',
        isLogin: false,
      };
    }
    if (code.startsWith('serverError_')) {
      const status = code.replace('serverError_', '');
      const localized = chrome.i18n.getMessage('serverError', [status]);
      return { message: localized || `Server error (${status})`, isLogin: false };
    }
    if (code.startsWith('httpError_')) {
      const status = code.replace('httpError_', '');
      const localized = chrome.i18n.getMessage('httpError', [status]);
      return { message: localized || `HTTP error (${status})`, isLogin: false };
    }
    const localized = chrome.i18n.getMessage(code);
    return { message: localized || code, isLogin: false };
  };

  useEffect(() => {
    let active = true;
    manager.fetchAccounts()
      .then(result => { if (active) setAccounts(result); })
      .catch(err => { if (active) setErrorState(formatError(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [manager, reloadTrigger]);

  useEffect(() => {
    if (!notice) return;
    const timer = notice.copied
      ? setTimeout(() => window.close(), 500)
      : setTimeout(() => setNotice(null), notice.failed ? 5000 : 2700);
    return () => clearTimeout(timer);
  }, [notice]);

  const handleSelect = async (handle: string) => {
    if (applying.current || notice?.copied) return;
    applying.current = true;
    setNotice(null);
    try {
      const key = await manager.applyHandle(handle);
      setNotice({
        message: chrome.i18n.getMessage(key),
        failed: false,
        copied: key === 'copiedFallback' || key === 'copiedIncompatible',
      });
    } catch {
      setNotice({ message: chrome.i18n.getMessage('copyFailed'), failed: true });
    } finally {
      applying.current = false;
    }
  };

  const empty = !loading && (errorState?.isLogin || (!errorState && !accounts.length));
  const openSite = (path = '') => chrome.tabs.create({ url: 'https://atpassport.net' + path });

  return (
    <main className="popup-container">
      <header className="header">
        <button type="button" className="brand" onClick={() => openSite()} title="Go to atpassport.net">
          <img src="/icons/passport.svg" width="20" height="20" alt="" />
          atpassport
        </button>
        <span className="protocol">ATPROTO</span>
      </header>

      {loading && (
        <div className="loading-container" role="status">
          <Loader2 className="spinner" size={22} aria-hidden />
          {chrome.i18n.getMessage('processing')}
        </div>
      )}

      {!loading && errorState && !errorState.isLogin && (
        <div className="error-box">
          <AlertCircle size={26} aria-hidden />
          <span role="alert">{errorState.message}</span>
          <button type="button" className="retry-button" onClick={() => {
            setLoading(true);
            setErrorState(null);
            setReloadTrigger(prev => prev + 1);
          }}>
            <RefreshCw size={15} aria-hidden />
            {chrome.i18n.getMessage('retry')}
          </button>
        </div>
      )}

      {empty && (
        <div className="empty-state">
          <div className="blank-passport" aria-hidden="true">
            <div className="mini-cover"><Plane size={14} /> PASSPORT</div>
            <div className="mini-page">
              <User size={40} />
              <div>NAME<i />HANDLE<i /></div>
            </div>
          </div>
          <strong>{chrome.i18n.getMessage('noHandles')}</strong>
          <button type="button" className="register" onClick={() => openSite('/handles?register=1')}>
            <Plus size={16} aria-hidden />
            {chrome.i18n.getMessage('loginRequired')}
          </button>
        </div>
      )}

      {!loading && !errorState && accounts.length > 0 && (
        <>
          <div className="handle-list">
            {accounts.map(account => {
              const handle = account.handle.replace(/^@/, '');
              return (
                <button key={handle} type="button" className="handle-item"
                  title={'@' + handle} onClick={() => handleSelect(handle)}>
                  <span className="avatar">
                    {account.avatar && (
                      <img key={account.avatar} src={account.avatar} alt="" onError={e => { e.currentTarget.hidden = true; }} />
                    )}
                    <User size={20} aria-hidden />
                  </span>
                  <span className="identity">
                    {account.displayName && <strong>{account.displayName}</strong>}
                    <span>@{handle}</span>
                  </span>
                  <Copy className="copy-icon" size={16} aria-hidden />
                </button>
              );
            })}
          </div>
          <footer className="footer">
            <button type="button" className="footer-link" onClick={() => openSite('/handles')}>
              <Plane size={17} aria-hidden />
              {chrome.i18n.getMessage('footerNote')}
            </button>
          </footer>
        </>
      )}
      {notice && (
        <div className="toast" role={notice.failed ? 'alert' : 'status'}>
          {notice.failed ? <AlertCircle size={17} aria-hidden /> : <CheckCircle size={17} aria-hidden />}
          {notice.message}
        </div>
      )}
    </main>
  );
};

export default Popup;
