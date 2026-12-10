import assert from 'node:assert/strict';
import test from 'node:test';
import { ReconnectStateMachine } from '../src/services/reconnectStateMachine';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('reconnect state machine recovers with exponential backoff without losing state', async () => {
  const states: string[] = [];
  const machine = new ReconnectStateMachine((state) => states.push(state), 1, 4);
  let attempts = 0;

  await machine.connect(async () => {});
  machine.handleUnexpectedDisconnect(async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('EMI transient');
  });

  assert.equal(machine.currentState, 'reconnecting');
  await wait(20);
  assert.equal(machine.currentState, 'connected');
  assert.equal(attempts, 2);
  assert.deepEqual(states, ['connecting', 'connected', 'reconnecting', 'connected']);
  machine.stop();
});
