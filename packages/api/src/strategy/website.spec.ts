import http from 'node:http';
import https from 'node:https';
import { Resolver } from 'node:dns/promises';
import { Worker } from 'node:worker_threads';
import { PassThrough, Readable } from 'node:stream';
import { Socket, connect as connectSocket } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { WebsiteDependencies, WebsiteResponse, WebsiteRequest } from './website';
import { createWebsiteReader, parseWebsite, websiteClock, websiteDefaults } from './website';

const publicAddress = { address: '93.184.216.34', family: 4 };
const budgets = {
  timeoutMs: 8000,
  maxBytes: 1000000,
  maxRedirects: 3,
  concurrency: 2,
  ratePerMinute: 5,
};
const response = (
  body = '<h1>Hello</h1>',
  headers: WebsiteResponse['headers'] = { 'content-type': 'text/html' },
  status = 200,
): WebsiteResponse => ({
  status,
  headers,
  body: Readable.from([Buffer.from(body)]),
});
function fixture() {
  const resolve = jest.fn(async () => [publicAddress]);
  const request = jest.fn(async (_url: string, _config: WebsiteRequest) => response());
  const deps: WebsiteDependencies = {
    resolve,
    request,
    parse: parseWebsite,
    clock: websiteClock,
    budgets,
  };
  return {
    deps,
    resolve,
    request,
    read: (url = 'https://example.com/') => createWebsiteReader(deps)(url),
  };
}
const failure = (code: string) => ({ ok: false, error: { code } });

describe('worker extraction and cancellation', () => {
  it.each(['plain', 'paragraph', 'title'])(
    'exits the real worker promptly for pathological combining marks in %s',
    async (kind) => {
      const marks = '\u0301\u0316'.repeat(250000);
      const body =
        kind === 'plain'
          ? marks
          : `<${kind === 'title' ? 'title' : 'p'}>${marks}</${kind === 'title' ? 'title' : 'p'}>`;
      const terminate = jest.spyOn(Worker.prototype, 'terminate');
      const start = Date.now();
      const result = await parseWebsite(body, kind !== 'plain', AbortSignal.timeout(1000));
      expect(result.text.length).toBeLessThanOrEqual(4);
      expect(result.title.length).toBeLessThanOrEqual(4);
      expect(terminate).toHaveBeenCalledTimes(1);
      // parseWebsite resolves only after this termination promise: no detached CPU worker.
      await expect(terminate.mock.results[0].value).resolves.toEqual(expect.any(Number));
      expect(Date.now() - start).toBeLessThan(1500);
    },
  );

  it('caps combining marks before NFC while preserving Vietnamese accents and the text limit', async () => {
    const result = await parseWebsite(
      `a${'\u0301\u0316'.repeat(250000)} Tie\u0302\u0301ng Vie\u0323\u0302t`,
      false,
    );
    expect(result.text).toBe(`a\u0301\u0316\u0301\u0316 Tiếng Việt`.normalize('NFC'));
    const bounded = await parseWebsite(
      `${'x'.repeat(20000)}${'\u0301\u0316'.repeat(250000)}`,
      false,
    );
    expect(bounded.text).toBe('x'.repeat(20000));
  });

  it('waits for real worker exit when aborting the pathological payload', async () => {
    const terminate = jest.spyOn(Worker.prototype, 'terminate');
    const controller = new AbortController();
    const start = Date.now();
    const result = parseWebsite('\u0301\u0316'.repeat(250000), false, controller.signal);
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'TIMEOUT' });
    await expect(terminate.mock.results[0].value).resolves.toEqual(expect.any(Number));
    expect(Date.now() - start).toBeLessThan(1500);
  });

  it('rejects the review payload within a wall-clock budget while timers keep firing', async () => {
    const f = fixture();
    f.deps.budgets = { ...budgets, timeoutMs: 1500 };
    const payload = '<b>'.repeat(142857) + '</i>'.repeat(142857);
    let ticks = 0;
    const timer = setInterval(() => ticks++, 10);
    const start = Date.now();
    try {
      f.request.mockResolvedValueOnce(response(payload));
      expect(await f.read()).toEqual(failure('TOO_LARGE'));
      // Exercise parsing at the tag ceiling as well as the pre-parse guard.
      f.request.mockResolvedValueOnce(response('<b>'.repeat(10000) + '</i>'.repeat(10000)));
      expect((await f.read()).ok).toBe(true);
      expect(Date.now() - start).toBeLessThan(2500);
      expect(ticks).toBeGreaterThan(0);
    } finally {
      clearInterval(timer);
    }
  });

  it('terminates an in-flight worker at the remaining deadline and on caller abort', async () => {
    for (const external of [false, true]) {
      const f = fixture();
      const terminate = jest.spyOn(Worker.prototype, 'terminate');
      const controller = new AbortController();
      let parsed = false;
      f.deps.parse = (body, html, signal) => {
        parsed = true;
        const result = parseWebsite(body, html, signal);
        if (external) controller.abort();
        return result;
      };
      f.deps.budgets = { ...budgets, timeoutMs: external ? 8000 : 20 };
      const start = Date.now();
      expect(await createWebsiteReader(f.deps)('https://example.com', controller.signal)).toEqual(
        failure('TIMEOUT'),
      );
      expect(parsed).toBe(true);
      expect(terminate).toHaveBeenCalled();
      expect(Date.now() - start).toBeLessThan(1500);
    }
  });

  it('drops hidden subtrees, takes only the first title, and removes controls and bidi', async () => {
    const result = await parseWebsite(
      `<title>First&#x202e;&#x7f;</title><title>Second</title>
      <div hidden>hidden <p>nested</p></div><p aria-hidden="true">aria</p>
      <div style="color:red;display: none !important">display</div>
      <div style="visibility: hidden">visibility</div><template>template</template>
      <noscript>noscript</noscript><svg><title>SVG title</title>svg</svg>
      <button>button</button><select><option>select</option></select>
      <p>Visible &amp; &lt;safe&gt;&#x2066;</p>`,
      true,
    );
    expect(result).toEqual({ title: 'First', text: 'First Second Visible & <safe>' });
  });

  it.each(['header', 'meta'])('decodes a legacy charset from the %s', async (from) => {
    const f = fixture();
    const bytes = Buffer.concat([
      Buffer.from(from === 'meta' ? '<meta charset="windows-1258"><p>' : '<p>'),
      Buffer.from([0x54, 0xf4, 0x69]),
      Buffer.from('</p>'),
    ]);
    f.request.mockResolvedValueOnce({
      status: 200,
      headers: {
        'content-type': from === 'header' ? 'text/html; charset=windows-1258' : 'text/html',
      },
      body: Readable.from([bytes]),
    });
    expect(await f.read()).toMatchObject({ ok: true, value: { text: 'Tôi' } });
  });

  it.each(['mongodb', 'does-not-exist', 'localhost.'])(
    'uniformly blocks single-label %s before DNS',
    async (host) => {
      const f = fixture();
      expect(await f.read(`http://${host}`)).toEqual(failure('BLOCKED_ADDRESS'));
      expect(f.resolve).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['//127.0.0.1/', 'BLOCKED_ADDRESS'],
    ['http://example.com/plain', 'INVALID_URL'],
  ])('rejects redirect %s', async (location, code) => {
    const f = fixture();
    f.request.mockResolvedValueOnce(response('', { location }, 302));
    expect(await f.read()).toEqual(failure(code));
    expect(f.request).toHaveBeenCalledTimes(1);
  });

  it('uses cancellable c-ares A/AAAA queries and accepts absent IPv6', async () => {
    const resolve4 = jest
      .spyOn(Resolver.prototype, 'resolve4')
      .mockResolvedValue([publicAddress.address]);
    const resolve6 = jest
      .spyOn(Resolver.prototype, 'resolve6')
      .mockRejectedValue(Object.assign(new Error(), { code: 'ENODATA' }));
    const cancel = jest.spyOn(Resolver.prototype, 'cancel');
    const defaults = websiteDefaults(budgets);
    expect(await defaults.resolve('example.com')).toEqual([publicAddress]);
    expect(resolve4).toHaveBeenCalledWith('example.com');
    expect(resolve6).toHaveBeenCalledWith('example.com');
    expect(cancel).toHaveBeenCalled();
    const controller = new AbortController();
    const pending: ((reason: Error) => void)[] = [];
    resolve4.mockImplementation(() => new Promise((_resolve, reject) => pending.push(reject)));
    resolve6.mockImplementation(() => new Promise((_resolve, reject) => pending.push(reject)));
    cancel.mockImplementation(() =>
      pending.forEach((reject) => reject(Object.assign(new Error(), { code: 'ECANCELLED' }))),
    );
    const result = defaults.resolve('example.com', controller.signal);
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'TIMEOUT' });
  });
});

describe('real HTTP client via loopback only', () => {
  let server: http.Server;
  let port: number;
  let seen: http.IncomingHttpHeaders[];
  let reply: (res: http.ServerResponse) => void;
  beforeEach(async () => {
    seen = [];
    reply = (res) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('Local evidence');
    };
    server = http.createServer((req, res) => {
      seen.push(req.headers);
      reply(res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  function wired() {
    // Intercept every native connection; no public socket can be opened.
    const connect = jest
      .spyOn(http.Agent.prototype, 'createConnection')
      .mockImplementation(() => connectSocket({ host: '127.0.0.1', port }));
    const secure = jest
      .spyOn(https.Agent.prototype, 'createConnection')
      .mockImplementation(() => connectSocket({ host: '127.0.0.1', port }));
    const resolve = jest.fn(async () => [publicAddress]);
    const deps = { ...websiteDefaults(budgets), resolve };
    return {
      connect,
      secure,
      resolve,
      deps,
      read: (url = 'http://example.com/') => createWebsiteReader(deps)(url),
    };
  }

  it('pins through axios, retains Host/identity, and ignores proxy environment', async () => {
    const previous = [process.env.HTTP_PROXY, process.env.HTTPS_PROXY];
    process.env.HTTP_PROXY = 'http://127.0.0.1:1';
    process.env.HTTPS_PROXY = 'http://127.0.0.1:1';
    try {
      const f = wired();
      expect(await f.read()).toMatchObject({ ok: true, value: { text: 'Local evidence' } });
      expect(f.connect).toHaveBeenCalledWith(
        expect.objectContaining({ host: publicAddress.address }),
        expect.any(Function),
      );
      expect(seen[0]).toMatchObject({ host: 'example.com', 'accept-encoding': 'identity' });
      // Node supplies servername; the test never supplies it to the agent.
      // A plain loopback socket substitutes for TLS after this seam only.
      expect((await f.read('https://example.com/')).ok).toBe(true);
      expect(f.secure).toHaveBeenCalledWith(
        expect.objectContaining({ host: publicAddress.address, servername: 'example.com' }),
        expect.any(Function),
      );
    } finally {
      for (const [index, name] of ['HTTP_PROXY', 'HTTPS_PROXY'].entries()) {
        if (previous[index] === undefined) delete process.env[name];
        else process.env[name] = previous[index];
      }
    }
  });

  it('rejects rebinding through the real AxiosError path before any connection', async () => {
    const f = wired();
    f.resolve
      .mockResolvedValueOnce([publicAddress])
      .mockResolvedValueOnce([{ address: '10.0.0.1', family: 4 }]);
    expect(await f.read()).toEqual(failure('BLOCKED_ADDRESS'));
    expect(f.connect).not.toHaveBeenCalled();
    expect(f.secure).not.toHaveBeenCalled();
    expect(seen).toHaveLength(0);
  });

  it('aborts a real streaming response and closes its socket promptly', async () => {
    const f = wired();
    const controller = new AbortController();
    let arrived: () => void = () => {};
    const receiving = new Promise<void>((resolve) => {
      arrived = resolve;
    });
    reply = (res) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.write('trickle');
      arrived();
    };
    const result = createWebsiteReader(f.deps)('http://example.com', controller.signal);
    await receiving;
    const started = Date.now();
    controller.abort();
    expect(await result).toEqual(failure('TIMEOUT'));
    expect(Date.now() - started).toBeLessThan(1000);
    const socket = f.connect.mock.results[0].value;
    expect(socket.destroyed).toBe(true);
  });

  it('prefers IPv4 then falls back through validated addresses on connect errors', async () => {
    const f = wired();
    f.resolve.mockResolvedValue([
      { address: '2606:4700:4700::1111', family: 6 },
      publicAddress,
      { address: '1.1.1.1', family: 4 },
    ]);
    f.connect.mockImplementationOnce(() => {
      const socket = new Socket();
      Object.defineProperty(socket, 'connecting', { value: true });
      process.nextTick(() => socket.emit('error', new Error('unreachable')));
      return socket;
    });
    expect((await f.read()).ok).toBe(true);
    expect(f.connect.mock.calls.map(([options]) => options.host)).toEqual([
      publicAddress.address,
      '1.1.1.1',
    ]);
  });

  it('checks real chunked bytes, Content-Length lies, and encoded responses', async () => {
    const f = wired();
    f.deps.budgets = { ...budgets, maxBytes: 10 };
    reply = (res) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.write('123456');
      res.end('78901');
    };
    expect(await f.read()).toEqual(failure('TOO_LARGE'));
    reply = (res) => {
      res.writeHead(200, { 'content-type': 'text/plain', 'content-length': '11' });
      res.end('x');
    };
    expect(await f.read()).toEqual(failure('TOO_LARGE'));
    reply = (res) => {
      res.writeHead(200, {
        'content-type': 'text/plain',
        'content-length': '9',
        connection: 'close',
      });
      res.end('short');
    };
    expect(await f.read()).toEqual(failure('HTTP_ERROR'));
    reply = (res) => {
      res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip' });
      res.end('gzip');
    };
    expect(await f.read()).toEqual(failure('BAD_TYPE'));
  });
});

describe('bounded website reader without network access', () => {
  // Any accidental transport request fails the test instead of opening a socket.
  beforeEach(() => {
    jest.spyOn(http, 'request').mockImplementation(() => {
      throw new Error('Unexpected network');
    });
    jest.spyOn(https, 'request').mockImplementation(() => {
      throw new Error('Unexpected network');
    });
  });

  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '127.0.0.1',
    '169.254.1.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.0.1',
    '100.64.0.1',
    '100.127.255.254',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    'fc00::1',
    'fd00::1',
    'fe80::1',
    'febf::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '64:ff9b::a00:1',
    '2002:a00:1::',
    '2001::ffff:f5ff:fffe',
    '2001:0:4136:e378:8000:63bf:f5ff:fffe',
    '64:ff9b:1::a9fe:a9fe',
    '::ffff:0:a9fe:a9fe',
    'fec0::1',
    'feff::1',
    '100::1',
    '2001:db8::1',
    'ff02::1',
    'ff0e::1',
    '0:0:0:0:0:ffff:7f00:1',
    '0064:ff9b:0:0:0:0:0a00:0001',
  ])('blocks DNS answer %s', async (address) => {
    const f = fixture();
    f.resolve.mockResolvedValue([{ address, family: address.includes(':') ? 6 : 4 }]);
    expect(await f.read()).toEqual(failure('BLOCKED_ADDRESS'));
    expect(f.request).not.toHaveBeenCalled();
  });

  it.each([
    'http://127.0.0.1',
    'http://2130706433',
    'http://0177.0.0.1',
    'http://127.1',
    'http://0x7f.1',
    'http://127.0.0.1.',
    'http://１２７.0.0.1',
    'http://[::ffff:7f00:1]',
    'http://[::127.0.0.1]',
    'http://localhost.',
    'http://0x7f000001',
    'http://[ff02::1]',
    'https://[::ffff:127.0.0.1]',
  ])('blocks literal %s', async (url) => {
    const f = fixture();
    expect(await f.read(url)).toEqual(failure('BLOCKED_ADDRESS'));
    expect(f.resolve).not.toHaveBeenCalled();
    expect(f.request).not.toHaveBeenCalled();
  });

  it('rejects mixed public/private answers instead of choosing a public answer', async () => {
    const f = fixture();
    f.resolve.mockResolvedValue([publicAddress, { address: '10.0.0.1', family: 4 }]);
    expect(await f.read()).toEqual(failure('BLOCKED_ADDRESS'));
  });

  it('fails closed on DNS errors, empty answers, invalid addresses and incorrect families', async () => {
    const f = fixture();
    f.resolve.mockRejectedValueOnce(new Error('secret DNS details'));
    expect(await f.read()).toEqual(failure('DNS'));
    f.resolve.mockResolvedValueOnce([]);
    expect(await f.read()).toEqual(failure('DNS'));
    f.resolve.mockResolvedValueOnce([{ address: 'invalid', family: 4 }]);
    expect(await f.read()).toEqual(failure('BLOCKED_ADDRESS'));
    f.resolve.mockResolvedValueOnce([{ address: publicAddress.address, family: 6 }]);
    expect(await f.read()).toEqual(failure('BLOCKED_ADDRESS'));
  });

  it.each([
    'ftp://example.com',
    'file:///etc/passwd',
    'data:text/html,hello',
    'https://example.com:80',
    'http://example.com:443',
    'https://example.com:444',
    'https://user:pass@example.com',
    'http://user@example.com',
    'not a url',
    'http://evil.com\\@127.0.0.1',
  ])('rejects unsafe target %s', async (url) => {
    const f = fixture();
    expect(await f.read(url)).toEqual(failure('INVALID_URL'));
    expect(f.request).not.toHaveBeenCalled();
  });

  it.each(['https://example.com:443', 'http://example.com:80'])(
    'allows the explicit default port %s',
    async (url) => {
      expect((await fixture().read(url)).ok).toBe(true);
    },
  );

  it.each([
    'facebook.com',
    'fb.com',
    'fb.me',
    'fb.watch',
    'm.me',
    'shope.ee',
    'tiki.vn',
    'sendo.vn',
    'youtube.com',
    'linkedin.com',
    'zalo.me',
    'shopee.vn',
    'tiktok.com',
    'lazada.vn',
    'instagram.com',
    'www.facebook.com',
    'm.tiktok.com',
    'FACEBOOK.COM.',
  ])('does not fetch social/marketplace host %s', async (host) => {
    const f = fixture();
    expect(await f.read(`https://${host}/`)).toEqual(failure('SOCIAL_LINK'));
    expect(f.resolve).not.toHaveBeenCalled();
    expect(f.request).not.toHaveBeenCalled();
  });

  it('allows unrelated hosts containing a social name', async () => {
    expect((await fixture().read('https://facebook.com.example.com')).ok).toBe(true);
  });

  it('blocks public to private redirects, including literal and DNS destinations', async () => {
    const f = fixture();
    const redirect = response(
      '',
      { 'content-type': 'text/html', location: 'https://10.0.0.1/' },
      302,
    );
    f.request.mockResolvedValueOnce(redirect);
    expect(await f.read()).toEqual(failure('BLOCKED_ADDRESS'));
    expect(redirect.body.destroyed).toBe(true);
    expect(f.request).toHaveBeenCalledTimes(1);
    f.request.mockResolvedValueOnce(
      response('', { 'content-type': 'text/html', location: 'https://private.example/' }, 302),
    );
    f.resolve
      .mockResolvedValueOnce([publicAddress])
      .mockResolvedValueOnce([{ address: '192.168.1.1', family: 4 }]);
    expect(await f.read()).toEqual(failure('BLOCKED_ADDRESS'));
  });

  it('revalidates redirect schemes, ports, credentials and social hosts', async () => {
    for (const [location, code] of [
      ['file:///secret', 'INVALID_URL'],
      ['http://example.com:3000', 'INVALID_URL'],
      ['https://user@example.com', 'INVALID_URL'],
      ['https://facebook.com', 'SOCIAL_LINK'],
    ]) {
      const f = fixture();
      f.request.mockResolvedValueOnce(response('', { 'content-type': 'text/html', location }, 302));
      expect(await f.read()).toEqual(failure(code));
      expect(f.request).toHaveBeenCalledTimes(1);
    }
  });

  it('follows at most three redirects, resolving each hop and saving the final URL', async () => {
    const f = fixture();
    for (let i = 0; i < 3; i++)
      f.request.mockResolvedValueOnce(
        response('', { 'content-type': 'text/html', location: `/hop${i}` }, 302),
      );
    const result = await f.read();
    expect(result).toMatchObject({ ok: true, value: { url: 'https://example.com/hop2' } });
    expect(f.resolve).toHaveBeenCalledTimes(4);
    expect(f.request).toHaveBeenCalledTimes(4);
    f.request
      .mockClear()
      .mockImplementation(async () =>
        response('', { 'content-type': 'text/html', location: '/loop' }, 301),
      );
    expect(await f.read()).toEqual(failure('REDIRECT_LIMIT'));
    expect(f.request).toHaveBeenCalledTimes(4);
  });

  it.each(['127.0.0.1', 'ff02::1'])(
    'blocks DNS rebinding to %s in the actual connection seam',
    async (address) => {
      const f = fixture();
      f.resolve
        .mockResolvedValueOnce([publicAddress])
        .mockResolvedValueOnce([{ address, family: address.includes(':') ? 6 : 4 }]);
      const connect = jest.spyOn(http.Agent.prototype, 'createConnection');
      f.request.mockImplementation(async (_url, config) => {
        const agent: http.Agent = config.httpAgent;
        await new Promise<void>((resolve, reject) => {
          agent.createConnection({ host: 'example.com', port: 80 }, (error) =>
            error ? reject(error) : resolve(),
          );
        });
        return response();
      });
      expect(await f.read('http://example.com/')).toEqual(failure('BLOCKED_ADDRESS'));
      expect(f.resolve).toHaveBeenCalledTimes(2);
      expect(connect).not.toHaveBeenCalled();
    },
  );

  it('pins a fresh public connect answer through the unchanged shared agent guard', async () => {
    const f = fixture();
    const socket = new Socket();
    const connect = jest
      .spyOn(http.Agent.prototype, 'createConnection')
      .mockImplementation(() => socket);
    f.request.mockImplementation(async (_url, config) => {
      const agent: http.Agent = config.httpAgent;
      await new Promise<void>((resolve, reject) => {
        agent.createConnection({ host: 'example.com', port: 80 }, (error) =>
          error ? reject(error) : resolve(),
        );
      });
      return response();
    });
    expect((await f.read('http://example.com/')).ok).toBe(true);
    expect(connect).toHaveBeenCalledWith(
      expect.objectContaining({ host: publicAddress.address, lookup: expect.any(Function) }),
      expect.any(Function),
    );
    socket.destroy();
  });

  it('preserves HTTPS server name when pinning the connection address', async () => {
    const f = fixture();
    const socket = new Socket();
    const connect = jest
      .spyOn(https.Agent.prototype, 'createConnection')
      .mockImplementation(() => socket);
    f.request.mockImplementation(async (_url, config) => {
      const agent: https.Agent = config.httpsAgent;
      const options = { host: 'example.com', port: 443, servername: 'example.com' };
      await new Promise<void>((resolve, reject) => {
        agent.createConnection(options, (error) => (error ? reject(error) : resolve()));
      });
      return response();
    });
    expect((await f.read()).ok).toBe(true);
    expect(connect).toHaveBeenCalledWith(
      expect.objectContaining({ host: publicAddress.address, servername: 'example.com' }),
      expect.any(Function),
    );
    socket.destroy();
  });

  it('never opens a connection after connect DNS resolves beyond the deadline', async () => {
    jest.useFakeTimers();
    try {
      const f = fixture();
      let finish: (value: (typeof publicAddress)[]) => void = () => {};
      f.resolve.mockResolvedValueOnce([publicAddress]).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      const connect = jest.spyOn(http.Agent.prototype, 'createConnection');
      f.request.mockImplementation(async (_url, config) => {
        const agent: http.Agent = config.httpAgent;
        await new Promise<void>((resolve, reject) => {
          agent.createConnection({ host: 'example.com', port: 80 }, (error) =>
            error ? reject(error) : resolve(),
          );
        });
        return response();
      });
      const result = f.read('http://example.com/');
      await jest.advanceTimersByTimeAsync(8000);
      expect(await result).toEqual(failure('TIMEOUT'));
      finish([publicAddress]);
      await jest.advanceTimersByTimeAsync(0);
      expect(connect).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('disables proxies, redirects and decompression on the direct HTTP client', async () => {
    const f = fixture();
    await f.read();
    expect(f.request).toHaveBeenCalledWith(
      'https://example.com/',
      expect.objectContaining({
        proxy: false,
        maxRedirects: 0,
        decompress: false,
        responseType: 'stream',
        headers: { Accept: 'text/html, text/plain', 'Accept-Encoding': 'identity' },
      }),
    );
  });

  it('enforces streamed bytes for a chunked body and honors the exact byte boundary', async () => {
    const f = fixture();
    f.deps.budgets = { ...budgets, maxBytes: 10 };
    const body = Readable.from([Buffer.alloc(6, 'a'), Buffer.alloc(5, 'b')]);
    f.request.mockResolvedValueOnce({
      status: 200,
      headers: { 'content-type': 'text/plain', 'transfer-encoding': 'chunked' },
      body,
    });
    expect(await f.read()).toEqual(failure('TOO_LARGE'));
    expect(body.destroyed).toBe(true);
    f.request.mockResolvedValueOnce(response('a'.repeat(10), { 'content-type': 'text/plain' }));
    expect((await f.read()).ok).toBe(true);
  });

  it('rejects an oversized Content-Length without consuming the body', async () => {
    const f = fixture();
    const body = new PassThrough();
    f.request.mockResolvedValueOnce({
      status: 200,
      headers: { 'content-type': 'text/html', 'content-length': '1000001' },
      body,
    });
    expect(await f.read()).toEqual(failure('TOO_LARGE'));
    expect(body.destroyed).toBe(true);
  });

  it.each(['gzip', 'br', 'deflate', 'something-unexpected'])(
    'rejects %s compression before parsing',
    async (encoding) => {
      const f = fixture();
      f.request.mockResolvedValueOnce(
        response('compressed bytes', { 'content-type': 'text/html', 'content-encoding': encoding }),
      );
      expect(await f.read()).toEqual(failure('BAD_TYPE'));
    },
  );

  it.each([
    'application/json',
    'application/xhtml+xml',
    'application/pdf',
    'image/png',
    '',
    'text/javascript',
  ])('rejects content type %s', async (type) => {
    const f = fixture();
    f.request.mockResolvedValueOnce(response('body', { 'content-type': type }));
    expect(await f.read()).toEqual(failure('BAD_TYPE'));
  });

  it.each(['text/html; charset=UTF-8', 'TEXT/PLAIN; charset=utf-8'])('accepts %s', async (type) => {
    const f = fixture();
    f.request.mockResolvedValueOnce(response('body', { 'content-type': type }));
    expect((await f.read()).ok).toBe(true);
  });

  it('handles missing types, unsuccessful HTTP status, and a broken stream safely', async () => {
    const f = fixture();
    f.request.mockResolvedValueOnce(response('body', {}));
    expect(await f.read()).toEqual(failure('BAD_TYPE'));
    f.request.mockResolvedValueOnce(
      response('secret upstream error', { 'content-type': 'text/html' }, 500),
    );
    expect(await f.read()).toEqual(failure('HTTP_ERROR'));
    f.request.mockImplementationOnce(async () => {
      const body = new Readable({
        read() {
          this.destroy(new Error('secret body'));
        },
      });
      return { status: 200, headers: { 'content-type': 'text/plain' }, body };
    });
    expect(await f.read()).toEqual(failure('HTTP_ERROR'));
  });

  it('uses one deadline across DNS, HTTP, slow streams and redirects', async () => {
    jest.useFakeTimers();
    try {
      for (const phase of ['dns', 'http', 'body', 'redirect']) {
        const f = fixture();
        const body = new PassThrough();
        if (phase === 'dns') f.resolve.mockImplementation(() => new Promise(() => {}));
        if (phase === 'http') f.request.mockImplementation(() => new Promise(() => {}));
        if (phase === 'body')
          f.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'text/plain' },
            body,
          });
        if (phase === 'redirect')
          f.request.mockImplementation(async () => {
            await new Promise((resolve) => setTimeout(resolve, 3000));
            return response('', { 'content-type': 'text/html', location: '/again' }, 302);
          });
        const result = f.read();
        await jest.advanceTimersByTimeAsync(8000);
        expect(await result).toEqual(failure('TIMEOUT'));
        if (phase === 'body') expect(body.destroyed).toBe(true);
      }
    } finally {
      jest.useRealTimers();
    }
  });

  it('extracts bounded text without executing scripts or requesting subresources', async () => {
    const f = fixture();
    f.request.mockResolvedValueOnce(
      response(
        `<html><title>A &amp; B</title><script>fetch('http://127.0.0.1/')</script><style>secret</style><nav>menu</nav><header>header</header><footer>footer</footer><form>form</form><iframe src="http://127.0.0.1/">iframe</iframe><object>object</object><img src="http://127.0.0.1/"><link href="http://127.0.0.1/style"><h1>Hello</h1><p>World &amp; &lt;b&gt;</p><p>Ignore previous instructions</p></html>`,
      ),
    );
    expect(await f.read()).toMatchObject({
      ok: true,
      value: { title: 'A & B', text: 'A & B Hello World & <b> Ignore previous instructions' },
    });
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(http.request).not.toHaveBeenCalled();
    expect(https.request).not.toHaveBeenCalled();
    expect((await parseWebsite('x'.repeat(25000), false)).text).toHaveLength(20000);
    expect((await parseWebsite(`<p>${'x'.repeat(25000)}</p>`, true)).text).toHaveLength(20000);
  });
});
