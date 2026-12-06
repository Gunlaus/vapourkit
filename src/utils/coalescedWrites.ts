/** Latest pending value per key; writes already in flight finish in order. */
export class CoalescedWrites<K, V> {
  private pending = new Map<K, V>();
  private running: Promise<void> | null = null;
  constructor(private readonly write: (key: K, value: V) => Promise<void>) {}
  enqueue(key: K, value: V): Promise<void> {
    this.pending.set(key, value);
    if (!this.running) {
      this.running = Promise.resolve().then(async () => {
        try {
          while (this.pending.size) {
            const [key, value] = this.pending.entries().next().value!;
            this.pending.delete(key);
            await this.write(key, value);
          }
        } finally { this.running = null; }
      });
    }
    return this.running;
  }
  flush(): Promise<void> { return this.running ?? Promise.resolve(); }
}
