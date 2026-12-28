import React from 'react';
import { createRoot } from 'react-dom/client';
import { Popup } from './Popup';

document.documentElement.lang = chrome.i18n.getUILanguage();
const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<Popup />);
}
