import { ConnectionStatus } from '../types/diagnostic';

export type ReconnectState = Extract<
  ConnectionStatus,
  'disconnected' | 'connecting' | 'connected' | 'reconnecting'
>;

export class ReconnectStateMachine {
  private state: ReconnectState = 'disconnected';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private stopped = false;

  constructor(
    private readonly onState: (state: ReconnectState) => void,
    private readonly baseDelayMs = 1000,
    private readonly maxDelayMs = 30000
  ) {}

  get currentState(): ReconnectState {
    return this.state;
  }

  private transition(state: ReconnectState): void {
    this.state = state;
    this.onState(state);
  }

  async connect(connectFn: () => Promise<void>): Promise<void> {
    this.stopTimer();
    this.stopped = false;
    this.attempt = 0;
    this.transition('connecting');
    try {
      await connectFn();
      this.transition('connected');
    } catch (error) {
      this.transition('disconnected');
      throw error;
    }
  }

  handleUnexpectedDisconnect(reconnectFn: () => Promise<void>): void {
    if (this.stopped || this.state === 'reconnecting') return;
    this.stopped = false;
    this.attempt = 0;
    this.transition('reconnecting');
    this.schedule(reconnectFn);
  }

  private schedule(reconnectFn: () => Promise<void>): void {
    const delay = Math.min(this.baseDelayMs * 2 ** this.attempt, this.maxDelayMs);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tryReconnect(reconnectFn);
    }, delay);
  }

  private async tryReconnect(reconnectFn: () => Promise<void>): Promise<void> {
    if (this.stopped) return;
    try {
      await reconnectFn();
      this.attempt = 0;
      this.transition('connected');
    } catch {
      this.attempt += 1;
      this.schedule(reconnectFn);
    }
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  stop(): void {
    this.stopped = true;
    this.stopTimer();
    this.transition('disconnected');
  }
}
