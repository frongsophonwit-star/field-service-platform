import type { Request, Response, NextFunction } from 'express';

export type LogLevel = 'info' | 'warn' | 'error';

export function structuredLog(level: LogLevel, event: string, meta: Record<string, unknown> = {}): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...meta,
  };
  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

export class CircuitBreaker {
  public readonly name: string;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private state: 'CLOSED' | 'OPEN' | 'HALF_OPEN' = 'CLOSED';
  private failureCount = 0;
  private lastFailureTime = 0;

  constructor(name: string, failureThreshold = 3, resetTimeoutMs = 30_000) {
    this.name = name;
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
  }

  public getState(): 'CLOSED' | 'OPEN' | 'HALF_OPEN' {
    if (this.state === 'OPEN' && Date.now() - this.lastFailureTime >= this.resetTimeoutMs) {
      this.state = 'HALF_OPEN';
    }
    return this.state;
  }

  public async execute<T>(fn: () => Promise<T>): Promise<T> {
    const current = this.getState();
    if (current === 'OPEN') {
      throw new Error(`Circuit breaker OPEN for ${this.name}. Service temporarily isolated.`);
    }
    try {
      const result = await fn();
      this.failureCount = 0;
      this.state = 'CLOSED';
      return result;
    } catch (err) {
      this.failureCount += 1;
      this.lastFailureTime = Date.now();
      if (this.failureCount >= this.failureThreshold) {
        this.state = 'OPEN';
        structuredLog('warn', 'circuit_breaker_opened', {
          breaker: this.name,
          failures: this.failureCount,
        });
      }
      throw err;
    }
  }
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  timeoutMs?: number;
  shouldRetry?: (err: unknown) => boolean;
}

export async function withRetryAndTimeout<T>(
  operationName: string,
  fn: (signal: AbortSignal) => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 400;
  const maxDelayMs = options.maxDelayMs ?? 4000;
  const timeoutMs = options.timeoutMs ?? 45_000;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`Operation ${operationName} timed out after ${timeoutMs}ms`)), timeoutMs);
    try {
      const result = await fn(controller.signal);
      clearTimeout(timer);
      return result;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      const retryable = options.shouldRetry ? options.shouldRetry(err) : isTransientError(err);
      if (attempt >= maxAttempts || !retryable) {
        break;
      }
      const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1)) + Math.floor(Math.random() * 150);
      structuredLog('warn', 'retry_scheduled', {
        operation: operationName,
        attempt,
        delayMs: delay,
        error: err instanceof Error ? err.message : String(err),
      });
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastError;
}

export function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('unavailable')
  );
}

interface CacheEntry<T> {
  value: T;
  fetchedAt: string;
  expiresAt: number;
}

export class TTLCache<T> {
  private readonly defaultTtlMs: number;
  private readonly maxEntries: number;
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();

  constructor(defaultTtlMs = 60_000, maxEntries = 250) {
    this.defaultTtlMs = defaultTtlMs;
    this.maxEntries = maxEntries;
  }

  public get(key: string): { value: T; fetchedAt: string; isStale: boolean } | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return { value: entry.value, fetchedAt: entry.fetchedAt, isStale: false };
  }

  public set(key: string, value: T, ttlMs = this.defaultTtlMs): string {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    const fetchedAt = new Date().toISOString();
    this.store.set(key, { value, fetchedAt, expiresAt: Date.now() + ttlMs });
    return fetchedAt;
  }

  /**
   * Coalesces duplicate concurrent requests with the same key.
   */
  public async getOrFetch(key: string, fetcher: () => Promise<T>, ttlMs = this.defaultTtlMs): Promise<{ value: T; fetchedAt: string; fromCache: boolean }> {
    const cached = this.get(key);
    if (cached) {
      return { value: cached.value, fetchedAt: cached.fetchedAt, fromCache: true };
    }
    let pending = this.inFlight.get(key);
    if (!pending) {
      pending = fetcher().finally(() => {
        this.inFlight.delete(key);
      });
      this.inFlight.set(key, pending);
    }
    const value = await pending;
    const fetchedAt = this.set(key, value, ttlMs);
    return { value, fetchedAt, fromCache: false };
  }
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number; label: string }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${options.label}:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const now = Date.now();
    const record = hits.get(key);
    if (!record || now > record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    record.count += 1;
    if (record.count > options.maxRequests) {
      structuredLog('warn', 'rate_limit_exceeded', { label: options.label, ip: req.ip });
      res.status(429).json({
        error: 'เรียกใช้งาน API ถี่เกินกำหนด กรุณารอสักครู่แล้วลองใหม่อีกครั้ง',
        code: 'RATE_LIMITED',
        retryAfterSeconds: Math.ceil((record.resetAt - now) / 1000),
      });
      return;
    }
    next();
  };
}
