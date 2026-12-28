// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { BlueskyEmbedManager } from '../BlueskyEmbedManager';

let mockLocale = 'en';

vi.mock('next-intl', () => ({
  useLocale: () => mockLocale,
}));

describe('BlueskyEmbedManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    mockLocale = 'en';
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.bluesky;
  });

  it('sets accessible iframe titles, invokes window.bluesky.scan, and observes new iframes', async () => {
    const existingBsky = document.createElement('iframe');
    existingBsky.src = 'https://embed.bsky.app/embed/123';
    const existingOther = document.createElement('iframe');
    existingOther.src = 'https://example.com/widget';
    document.body.append(existingBsky, existingOther);

    const scan = vi.fn();
    window.bluesky = { scan };

    render(<BlueskyEmbedManager />);

    expect(existingBsky.getAttribute('title')).toBe('Bluesky post embed');
    expect(existingOther.getAttribute('title')).toBe('Embedded content');

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(scan).toHaveBeenCalledTimes(1);

    mockLocale = 'ja';
    const wrapper = document.createElement('div');
    const dynamicIframe = document.createElement('iframe');
    dynamicIframe.src = 'https://bsky.app/post/1';
    wrapper.appendChild(dynamicIframe);
    document.body.appendChild(wrapper);

    await Promise.resolve();
    expect(dynamicIframe.getAttribute('title')).toBe('Bluesky post embed');
  });
});
