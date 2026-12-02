import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderAt } from '@/test/renderAt';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('an ended Access session shows Sign in, which comes back to the same page', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ type: 'opaqueredirect', ok: false, status: 0 })));
  history.pushState({}, '', '/waiting');
  renderAt('/waiting');
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/api/sign-in?to=%2Fwaiting');
});
