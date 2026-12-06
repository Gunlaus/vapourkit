import { describe, expect, it, vi } from 'vitest';
import { SuccessCache } from './successCache';
describe('bounded probe success cache', () => {
  it('expires entries and isolates returned objects', () => {
    vi.useFakeTimers();
    try { const cache = new SuccessCache<{ ready: boolean }>(100, 2); cache.set('a', { ready: true });
      cache.get('a')!.ready = false; expect(cache.get('a')!.ready).toBe(true);
      cache.set('b', { ready: true }); cache.set('c', { ready: true }); expect(cache.get('a')).toBeUndefined();
      vi.advanceTimersByTime(101); expect(cache.get('b')).toBeUndefined();
    } finally { vi.useRealTimers(); }
  });
});
