'use strict';

/*
 * deploy/wechat-proxy/proxy-server.js 的单元测试（Node 内置 node:test，零第三方依赖）
 *
 * 运行：node --test deploy/wechat-proxy/proxy-server.test.js
 * 说明：测试不会访问真实微信服务器，所有上游请求都由本地 mock 服务器承接。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');

const {
  createProxyServer,
  redactUrl,
  sanitizeLogText,
  validateUpstreamUrl,
} = require('./proxy-server.js');

const TEST_TOKEN = 'test-token-abcdef0123456789';

/**
 * 启动一个监听随机端口的 HTTP Server，并返回端口与关闭方法。
 * @param {http.RequestListener} handler
 */
async function listen(handler) {
  const server = http.createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  return {
    server,
    port: address.port,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/**
 * 发起一次性 HTTP 请求（不跟随重定向），返回状态码、响应头与解析后的 JSON。
 * @param {string} url
 * @param {{ method?: string, headers?: Record<string, string>, body?: string | Buffer }} [options]
 */
async function requestJson(url, options = {}) {
  const method = options.method || 'POST';
  const headers = { ...(options.headers || {}) };
  const body = options.body;
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json;
        try {
          json = text ? JSON.parse(text) : undefined;
        } catch {
          json = undefined;
        }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

/**
 * 创建带本地 mock 上游的代理服务：代理收到的 https://api.weixin.qq.com/... URL
 * 在 fetchImpl 中被改写到本地 mock 服务器，从而既不联网也走完整的 fetch/HTTP 链路。
 * @param {{
 *   handler: (req: http.IncomingMessage, body: Buffer, url: string) => void,
 *   token?: string,
 *   maxBodyBytes?: number,
 * }} config
 */
async function createHarness(config) {
  const upstreamCalls = [];
  const mock = await listen((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      upstreamCalls.push({
        url: req.url,
        method: req.method,
        headers: req.headers,
        body,
      });
      config.handler(req, body, res);
    });
  });

  const logs = { info: [], error: [] };
  const originalFetch = fetch;
  const fetchImpl = (targetUrl, fetchOptions) => {
    const localUrl = String(targetUrl).replace('https://api.weixin.qq.com', `http://127.0.0.1:${mock.port}`);
    return originalFetch(localUrl, fetchOptions);
  };

  const proxy = createProxyServer({
    token: config.token || TEST_TOKEN,
    fetchImpl,
    maxBodyBytes: config.maxBodyBytes,
    logger: {
      info: (...args) => logs.info.push(args.join(' ')),
      error: (...args) => logs.error.push(args.join(' ')),
    },
  });
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  const proxyPort = proxy.address().port;
  const baseUrl = `http://127.0.0.1:${proxyPort}`;

  return {
    baseUrl,
    logs,
    upstreamCalls,
    close: async () => {
      proxy.closeAllConnections?.();
      mock.server.closeAllConnections?.();
      await new Promise((resolve) => proxy.close(() => resolve()));
      await mock.close();
    },
  };
}

test('validateUpstreamUrl 只允许 https://api.weixin.qq.com/ 下的地址', () => {
  assert.equal(validateUpstreamUrl('https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential').ok, true);
  assert.equal(validateUpstreamUrl('https://api.weixin.qq.com/cgi-bin/material/add_material?access_token=abc').ok, true);

  const rejected = [
    'http://api.weixin.qq.com/cgi-bin/token',
    'https://api.weixin.qq.com.evil.example/cgi-bin/token',
    'https://evil.example/api.weixin.qq.com/cgi-bin/token',
    'https://api.weixin.qq.com@evil.example/cgi-bin/token',
    'https://api.weixin.qq.com:8443/cgi-bin/token',
    'https://api.weixin.qq.com',
    'ftp://api.weixin.qq.com/cgi-bin/token',
    'ws://api.weixin.qq.com/cgi-bin/token',
    '//api.weixin.qq.com/cgi-bin/token',
    'javascript:void(0)',
    '',
    undefined,
    null,
  ];
  for (const candidate of rejected) {
    assert.equal(validateUpstreamUrl(candidate).ok, false, `应拒绝: ${String(candidate)}`);
  }
});

test('redactUrl / sanitizeLogText 不泄漏 access_token 与 secret', () => {
  const redacted = redactUrl('https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=wx123&secret=SUPER_SECRET');
  assert.equal(redacted.includes('SUPER_SECRET'), false);
  assert.equal(redacted.includes('wx123'), false);
  assert.equal(redacted.includes('grant_type=%2A%2A%2A') || redacted.includes('grant_type=***'), true);

  const text = sanitizeLogText('失败 https://api.weixin.qq.com/cgi-bin/token?access_token=TOKEN_XYZ&x=1 token=MY_PROXY_TOKEN', ['MY_PROXY_TOKEN']);
  assert.equal(text.includes('TOKEN_XYZ'), false);
  assert.equal(text.includes('MY_PROXY_TOKEN'), false);
});

test('PROXY_TOKEN 为空时拒绝创建服务', () => {
  assert.throws(() => createProxyServer({ token: '' }), /PROXY_TOKEN/);
  assert.throws(() => createProxyServer({ token: '   ' }), /PROXY_TOKEN/);
});

test('/healthz 返回 200 {ok:true}，其他未知路径返回 404', async () => {
  const harness = await createHarness({
    handler: (_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    },
  });
  try {
    const health = await requestJson(`${harness.baseUrl}/healthz`, { method: 'GET' });
    assert.equal(health.status, 200);
    assert.deepEqual(health.json, { ok: true });

    const notFound = await requestJson(`${harness.baseUrl}/anything-else`, { method: 'GET' });
    assert.equal(notFound.status, 404);
    assert.equal(typeof notFound.json.error, 'string');

    const wrongMethod = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, { method: 'GET' });
    assert.equal(wrongMethod.status, 405);
  } finally {
    await harness.close();
  }
});

test('鉴权：缺少 token 返回 401，错误 token 返回 403，均不转发上游', async () => {
  const harness = await createHarness({
    handler: (_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    },
  });
  try {
    const payload = JSON.stringify({ url: 'https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential', method: 'GET' });

    const missing = await requestJson(`${harness.baseUrl}/proxy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });
    assert.equal(missing.status, 401);
    assert.ok(missing.json && typeof missing.json.error === 'string');

    const wrongQuery = await requestJson(`${harness.baseUrl}/proxy?token=wrong-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });
    assert.equal(wrongQuery.status, 403);
    assert.ok(wrongQuery.json && typeof wrongQuery.json.error === 'string');

    const wrongBearer = await requestJson(`${harness.baseUrl}/proxy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer wrong-token' },
      body: payload,
    });
    assert.equal(wrongBearer.status, 403);
    assert.equal(harness.upstreamCalls.length, 0);
    // 日志不得出现明文 token
    const allLogs = [...harness.logs.info, ...harness.logs.error].join('\n');
    assert.equal(allLogs.includes('wrong-token'), false);
    assert.equal(allLogs.includes(TEST_TOKEN), false);
  } finally {
    await harness.close();
  }
});

test('鉴权：?token= 与 Authorization: Bearer 两条路径都可用，且支持 X-Client-Id', async () => {
  const harness = await createHarness({
    handler: (_req, body, res) => {
      const text = body.toString('utf8');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, echo: text ? JSON.parse(text) : null }));
    },
  });
  try {
    const queryPayload = JSON.stringify({
      url: 'https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=wxappid&secret=APPSECRET',
      method: 'GET',
    });
    const viaQuery = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'client-123' },
      body: queryPayload,
    });
    assert.equal(viaQuery.status, 200);
    assert.equal(viaQuery.json.ok, true);
    assert.equal(harness.upstreamCalls[0].method, 'GET');
    assert.equal(harness.upstreamCalls[0].body.length, 0);

    const bearerPayload = JSON.stringify({
      url: 'https://api.weixin.qq.com/cgi-bin/draft/add?access_token=ACCESS_TOKEN_VALUE',
      method: 'POST',
      data: { articles: [{ title: '测试标题' }] },
    });
    const viaBearer = await requestJson(`${harness.baseUrl}/proxy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_TOKEN}` },
      body: bearerPayload,
    });
    assert.equal(viaBearer.status, 200);
    assert.equal(viaBearer.json.ok, true);

    assert.equal(harness.upstreamCalls.length, 2);
    assert.equal(harness.upstreamCalls[1].method, 'POST');
    assert.equal(harness.upstreamCalls[1].headers['content-type'], 'application/json');
    assert.deepEqual(JSON.parse(harness.upstreamCalls[1].body.toString('utf8')), {
      articles: [{ title: '测试标题' }],
    });

    // 日志必须脱敏：不得出现 access_token / secret / 代理 token
    const allLogs = [...harness.logs.info, ...harness.logs.error].join('\n');
    assert.equal(allLogs.includes('APPSECRET'), false);
    assert.equal(allLogs.includes('ACCESS_TOKEN_VALUE'), false);
    assert.equal(allLogs.includes(TEST_TOKEN), false);
    assert.equal(allLogs.includes('wxappid'), false);
  } finally {
    await harness.close();
  }
});

test('URL 白名单：非 api.weixin.qq.com 或非 https 一律 400，不转发上游', async () => {
  const harness = await createHarness({
    handler: (_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    },
  });
  try {
    const badUrls = [
      'http://api.weixin.qq.com/cgi-bin/token',
      'https://api.weixin.qq.com.evil.example/steal',
      'https://evil.example/?url=https://api.weixin.qq.com/',
      'https://api.weixin.qq.com@evil.example/cgi-bin/token',
      'https://api.weixin.qq.com:8443/cgi-bin/token',
      'https://mp.weixin.qq.com/cgi-bin/token',
      '',
    ];
    for (const badUrl of badUrls) {
      const response = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: badUrl, method: 'GET' }),
      });
      assert.equal(response.status, 400, `应拒绝非法 URL: ${badUrl}`);
      assert.ok(response.json && typeof response.json.error === 'string');
    }
    // 缺少 url 字段同样拒绝
    const missingUrl = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'GET' }),
    });
    assert.equal(missingUrl.status, 400);
    assert.equal(harness.upstreamCalls.length, 0);
  } finally {
    await harness.close();
  }
});

test('JSON 转发：GET 与 POST 均原样透传微信响应状态码与 JSON', async () => {
  const harness = await createHarness({
    handler: (_req, body, res) => {
      const text = body.toString('utf8');
      if (!text) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ access_token: 'MOCK_ACCESS_TOKEN', expires_in: 7200 }));
        return;
      }
      const data = JSON.parse(text);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ media_id: 'MEDIA_123', errcode: 0, echo: data }));
    },
  });
  try {
    const getRes = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=wx123&secret=SECRET_ABC',
        method: 'GET',
      }),
    });
    assert.equal(getRes.status, 200);
    assert.deepEqual(getRes.json, { access_token: 'MOCK_ACCESS_TOKEN', expires_in: 7200 });
    assert.equal(harness.upstreamCalls[0].url, '/cgi-bin/token?grant_type=client_credential&appid=wx123&secret=SECRET_ABC');

    const postRes = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://api.weixin.qq.com/cgi-bin/freepublish/submit?access_token=MOCK_ACCESS_TOKEN',
        method: 'POST',
        data: { media_id: 'MEDIA_123' },
      }),
    });
    assert.equal(postRes.status, 200);
    assert.equal(postRes.json.media_id, 'MEDIA_123');
    assert.deepEqual(postRes.json.echo, { media_id: 'MEDIA_123' });
    assert.equal(harness.upstreamCalls[1].method, 'POST');
  } finally {
    await harness.close();
  }
});

test('JSON 转发：上游返回非 JSON 时返回 502 JSON 错误体', async () => {
  const harness = await createHarness({
    handler: (_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html>bad gateway</html>');
    },
  });
  try {
    const response = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://api.weixin.qq.com/cgi-bin/token', method: 'GET' }),
    });
    assert.equal(response.status, 502);
    assert.equal(typeof response.json.error, 'string');
  } finally {
    await harness.close();
  }
});

test('UPLOAD：base64 文件与 extraFields 正确转为 multipart/form-data 转发', async () => {
  const harness = await createHarness({
    handler: (_req, body, res) => {
      const raw = body.toString('latin1');
      const contentType = _req.headers['content-type'] || '';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        media_id: 'UPLOAD_OK',
        hasField: raw.includes('name="media"'),
        hasFileName: raw.includes('filename="video.mp4"'),
        hasMime: raw.includes('Content-Type: video/mp4'),
        hasDescription: raw.includes('name="description"'),
        contentTypeIsMultipart: contentType.startsWith('multipart/form-data; boundary='),
        payload: raw.includes('MOCK_VIDEO_BYTES') || raw.includes(Buffer.from('MOCK_VIDEO_BYTES').toString('base64')),
      }));
    },
  });
  try {
    const base64 = Buffer.from('MOCK_VIDEO_BYTES').toString('base64');
    const response = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'dev-1' },
      body: JSON.stringify({
        url: 'https://api.weixin.qq.com/cgi-bin/material/add_material?access_token=UPLOAD_TOKEN&type=video',
        method: 'UPLOAD',
        fileData: base64,
        fileName: 'video.mp4',
        mimeType: 'video/mp4',
        fieldName: 'media',
        extraFields: { description: JSON.stringify({ title: '视频标题', introduction: '简介' }) },
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.json.media_id, 'UPLOAD_OK');
    assert.equal(response.json.hasField, true);
    assert.equal(response.json.hasFileName, true);
    assert.equal(response.json.hasMime, true);
    assert.equal(response.json.hasDescription, true);
    assert.equal(response.json.contentTypeIsMultipart, true);
    assert.equal(response.json.payload, true);
    assert.equal(harness.upstreamCalls[0].method, 'POST');
  } finally {
    await harness.close();
  }
});

test('UPLOAD：缺少 fileData 返回 400 JSON 错误，不转发上游', async () => {
  const harness = await createHarness({
    handler: (_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    },
  });
  try {
    const response = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://api.weixin.qq.com/cgi-bin/media/uploadimg?access_token=x',
        method: 'UPLOAD',
      }),
    });
    assert.equal(response.status, 400);
    assert.equal(typeof response.json.error, 'string');
    assert.equal(harness.upstreamCalls.length, 0);
  } finally {
    await harness.close();
  }
});

test('请求体上限：默认 25MB，超限返回 413 JSON 错误', async () => {
  // 1) 默认上限常量应为 25MB
  const { DEFAULT_BODY_LIMIT_BYTES } = require('./proxy-server.js');
  assert.equal(DEFAULT_BODY_LIMIT_BYTES, 25 * 1024 * 1024);

  // 2) 用小上限验证实际读取逻辑
  const harness = await createHarness({
    maxBodyBytes: 1024,
    handler: (_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    },
  });
  try {
    const bigBody = JSON.stringify({
      url: 'https://api.weixin.qq.com/cgi-bin/media/uploadimg?access_token=x',
      method: 'POST',
      data: { blob: 'a'.repeat(4096) },
    });
    const response = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bigBody,
    });
    assert.equal(response.status, 413);
    assert.ok(response.json && typeof response.json.error === 'string');
    assert.equal(harness.upstreamCalls.length, 0);
  } finally {
    await harness.close();
  }

  // 3) 默认配置下，Content-Length 超过 25MB 时立即拒绝（不读取、不转发）
  const defaultHarness = await createHarness({
    handler: (_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    },
  });
  try {
    const { port } = new URL(defaultHarness.baseUrl);
    const status = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path: `/proxy?token=${TEST_TOKEN}`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': String(25 * 1024 * 1024 + 1),
          },
        },
        (res) => {
          res.resume();
          res.on('end', () => {
            resolve(res.statusCode);
            req.destroy();
          });
        }
      );
      req.on('error', reject);
      // 不发送实际 body，仅靠 Content-Length 头触发早期拒绝
      req.flushHeaders();
    });
    assert.equal(status, 413);
    assert.equal(defaultHarness.upstreamCalls.length, 0);
  } finally {
    await defaultHarness.close();
  }
});

test('非法 JSON 请求体返回 400 JSON 错误', async () => {
  const harness = await createHarness({
    handler: (_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    },
  });
  try {
    const response = await requestJson(`${harness.baseUrl}/proxy?token=${TEST_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    });
    assert.equal(response.status, 400);
    assert.equal(typeof response.json.error, 'string');
  } finally {
    await harness.close();
  }
});
