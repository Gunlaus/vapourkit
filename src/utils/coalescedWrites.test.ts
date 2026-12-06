import { describe, expect, it } from 'vitest';
import { CoalescedWrites } from './coalescedWrites';
describe('coalesced config writes', () => {
  it('keeps newest pending values across keys while preserving in-flight order and flush', async () => {
    const seen: string[] = [];
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    const writes = new CoalescedWrites<string, number>(async (key, value) => { seen.push(key + value); if (value === 1) await blocked; });
    const done = writes.enqueue('x', 1); await Promise.resolve();
    writes.enqueue('x', 2); writes.enqueue('y', 3); writes.enqueue('x', 4);
    release(); await done; await writes.flush();
    expect(seen).toEqual(['x1', 'x4', 'y3']);
    await writes.enqueue('x', 5); expect(seen[seen.length - 1]).toBe('x5');
  });
});
