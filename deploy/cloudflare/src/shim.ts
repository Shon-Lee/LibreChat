import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';

export interface ShimInput {
  params: Record<string, string | undefined>;
  query: Record<string, unknown>;
  body: unknown;
  userId: string | null;
  file?: { buffer: Buffer; size: number; originalname: string; mimetype: string };
  signal: AbortSignal;
}

export type ShimHandler = (req: ExpressRequest, res: ExpressResponse) => void | Promise<void>;

const encoder = new TextEncoder();

/**
 * Runs an Express-style handler against a Fetch Request and resolves with the Fetch Response.
 * `res.json` yields a buffered response; `res.write`/`flushHeaders` switch to a real streaming body.
 */
export function runHandler(
  handler: ShimHandler,
  input: ShimInput,
  ctx: ExecutionContext,
): Promise<Response> {
  return new Promise<Response>((resolve) => {
    const headers = new Headers();
    let status = 200;
    let sent = false;
    let ended = false;
    let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
    let tail: Promise<void> = Promise.resolve();
    const closers: (() => void)[] = [];

    input.signal.addEventListener('abort', () => closers.forEach((fn) => fn()), { once: true });

    const startStream = () => {
      if (sent) return;
      sent = true;
      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      writer = writable.getWriter();
      resolve(new Response(readable, { status, headers }));
    };

    const req = {
      params: input.params,
      query: input.query,
      body: input.body,
      user: input.userId ? { id: input.userId } : undefined,
      file: input.file,
      on(event: string, listener: () => void) {
        if (event === 'close') closers.push(listener);
        return req;
      },
    } as unknown as ExpressRequest;

    const res = {
      get headersSent() {
        return sent;
      },
      get writableEnded() {
        return ended;
      },
      status(code: number) {
        status = code;
        return res;
      },
      setHeader(name: string, value: string) {
        headers.set(name, value);
        return res;
      },
      flushHeaders() {
        startStream();
      },
      json(body: unknown) {
        if (sent) return res;
        sent = true;
        ended = true;
        headers.set('Content-Type', 'application/json; charset=utf-8');
        resolve(new Response(JSON.stringify(body), { status, headers }));
        return res;
      },
      write(chunk: string) {
        startStream();
        const active = writer;
        if (active && !ended) {
          const bytes = encoder.encode(chunk);
          tail = tail.then(() => active.write(bytes)).catch(() => undefined);
        }
        return true;
      },
      end() {
        if (ended) return;
        ended = true;
        if (writer) {
          const active = writer;
          tail = tail.then(() => active.close()).catch(() => undefined);
        } else if (!sent) {
          sent = true;
          resolve(new Response(null, { status, headers }));
        }
      },
    } as unknown as ExpressResponse;

    const work = (async () => {
      try {
        await handler(req, res);
      } catch (error) {
        console.error(
          JSON.stringify({ level: 'error', msg: 'handler crashed', name: (error as Error)?.name }),
        );
        if (!sent) {
          sent = true;
          ended = true;
          resolve(Response.json({ code: 'CEO_INTERNAL' }, { status: 500 }));
        }
      } finally {
        res.end();
        await tail;
      }
    })();
    ctx.waitUntil(work);
  });
}
