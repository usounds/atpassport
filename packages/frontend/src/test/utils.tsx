import React, { ReactElement } from 'react';
import { render, RenderOptions } from '@testing-library/react';
import { MantineProvider, createTheme } from '@mantine/core';
import { NextIntlClientProvider } from 'next-intl';
import { ThemeProvider } from '@/providers/ThemeProvider';

const theme = createTheme({});

// Some tests call vi.resetAllMocks() in beforeEach, which strips the
// implementation from the global matchMedia mock installed in setup.ts.
// ThemeProvider requires a working matchMedia during render and in effects.
function createMatchMediaMock() {
  return (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

function ensureMatchMedia() {
  if (typeof window === 'undefined') return;
  const current = window.matchMedia;
  let usable = typeof current === 'function';
  if (usable) {
    try {
      const result = current('(prefers-color-scheme: dark)');
      usable =
        Boolean(result) &&
        typeof result.matches === 'boolean' &&
        typeof result.addListener === 'function' &&
        typeof result.removeListener === 'function' &&
        typeof result.addEventListener === 'function' &&
        typeof result.removeEventListener === 'function';
    } catch {
      usable = false;
    }
  }
  if (!usable) {
    window.matchMedia = createMatchMediaMock();
  }
}

// Ensure all required messages are present
const messages = {
  Home: {
    manage_handle: 'Manage Handle',
    move_up: 'Move Up',
    move_down: 'Move Down',
    refresh_metadata: 'Refresh Metadata',
    delete: 'Delete',
    confirm_delete_title: 'Confirm Delete',
    confirm_delete_text: 'Are you sure you want to delete {handle}?',
    cancel: 'Cancel',
    add_handle: 'Add Handle',
    get_started: 'Get started',
    handle: 'Handle',
    placeholder_handle: 'e.g. alice.bsky.social',
    register: 'Add',
    agree_to_terms: 'I agree to the <terms>Terms</terms> and <privacy>Privacy Policy</privacy>',
    handle_not_found: 'Handle not found or missing PDS',
    already_registered: 'This handle is already registered',
    invalid_handle: 'Invalid handle format',
    handle_required: 'Please enter a handle',
    handle_limit_reached: 'Maximum 15 handles allowed.',
    title: 'atpassport',
  }
};

const AllTheProviders = ({ children }: { children: React.ReactNode }) => {
  ensureMatchMedia();
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      <ThemeProvider>
        <MantineProvider theme={theme}>
          {children}
        </MantineProvider>
      </ThemeProvider>
    </NextIntlClientProvider>
  );
};

const customRender = (
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>
) => render(ui, { wrapper: AllTheProviders, ...options });

export * from '@testing-library/react';
export { customRender as render };
