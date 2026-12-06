/** Short, bounded session cache: transient failures are never remembered. */
export class SuccessCache<T> {
  private values = new Map<string, { until: number; value: T }>();
  constructor(private readonly ttlMs = 300000, private readonly limit = 32) {}
  get(key: string): T | undefined {
    const entry = this.values.get(key);
    if (entry && entry.until > Date.now()) return structuredClone(entry.value);
    this.values.delete(key); return undefined;
  }
  set(key: string, value: T): void {
    this.values.delete(key);
    this.values.set(key, { until: Date.now() + this.ttlMs, value: structuredClone(value) });
    while (this.values.size > this.limit) this.values.delete(this.values.keys().next().value!);
  }
}
