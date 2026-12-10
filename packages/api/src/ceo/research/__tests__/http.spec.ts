import type { Response } from 'express';
import { DEFAULT_TOTAL_MS } from '../pipeline';
import { KEEPALIVE_MS, openStream } from '../http';

function fakeRes() {
  const writes: string[] = [];
  const res = {
    writableEnded: false,
    status: jest.fn(),
    setHeader: jest.fn(),
    flushHeaders: jest.fn(),
    write: (chunk: string) => {
      writes.push(chunk);
      return true;
    },
  };
  return { res: res as unknown as Response & { writableEnded: boolean }, writes };
}

describe('the research stream stays alive for the whole job', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('the job may run 15 minutes', () => {
    expect(DEFAULT_TOTAL_MS).toBe(15 * 60 * 1000);
  });

  it('the heartbeat is well under the ~100 s the edge tolerates', () => {
    expect(KEEPALIVE_MS).toBeLessThanOrEqual(30_000);
  });

  it('writes a comment line on every interval for the full 15 minutes, with no event in between', () => {
    const { res, writes } = fakeRes();
    const stream = openStream(res);
    jest.advanceTimersByTime(DEFAULT_TOTAL_MS);
    stream.stop();
    expect(writes.length).toBe(Math.floor(DEFAULT_TOTAL_MS / KEEPALIVE_MS));
    expect(writes.every((w) => w === ': keepalive\n\n')).toBe(true);
  });

  it('events and heartbeats interleave; a comment block carries no event', () => {
    const { res, writes } = fakeRes();
    const stream = openStream(res);
    stream.emit({ type: 'step', section: 'macro', state: 'running' } as never);
    jest.advanceTimersByTime(KEEPALIVE_MS);
    expect(writes[0]).toMatch(/^event: step\ndata: /);
    expect(writes[1]).toBe(': keepalive\n\n');
    stream.stop();
  });

  it('stops after stop() and does not write to a finished response', () => {
    const { res, writes } = fakeRes();
    const stream = openStream(res);
    stream.stop();
    jest.advanceTimersByTime(KEEPALIVE_MS * 4);
    expect(writes).toHaveLength(0);
    const other = fakeRes();
    const s2 = openStream(other.res);
    other.res.writableEnded = true;
    jest.advanceTimersByTime(KEEPALIVE_MS * 2);
    s2.emit({ type: 'done' } as never);
    s2.stop();
    expect(other.writes).toHaveLength(0);
  });
});
