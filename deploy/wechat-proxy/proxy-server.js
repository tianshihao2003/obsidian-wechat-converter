'use strict';

/*
 * 微信公众号 API 自建中转代理（单文件、零第三方依赖，需 Node.js >= 18）
 *
 * 与仓库 server/app.js 的插件协议保持兼容：
 *   插件 -> POST /proxy?token=<PROXY_TOKEN>（或 Authorization: Bearer <PROXY_TOKEN>）
 *   Body: {
 *     url, method: 'GET' | 'POST' | 'UPLOAD', data?,
 *     fileData?, fileName?, mimeType?, fieldName?, extraFields?
 *   }
 *   代理仅允许转发到 https://api.weixin.qq.com/*，并把微信返回的 JSON 原样回传。
 *
 * 安全说明：
 *   - 本服务不保存 AppSecret、access_token 等任何凭证，只在内存中转发请求。
 *   - 日志中不打印 token，且会对 URL 查询参数统一脱敏。
 *   - PROXY_TOKEN 必须通过环境变量提供，为空时拒绝启动。
 */

const http = require('node:http');
const { createHash, timingSafeEqual } = require('node:crypto');

const DEFAULT_PORT = 31337;
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_BODY_LIMIT_BYTES = 25 * 1024 * 1024;
const DEFAULT_UPSTREAM_TIMEOUT_MS = 120000;

const ALLOWED_UPSTREAM_PROTOCOL = 'https:';
const ALLOWED_UPSTREAM_HOST = 'api.weixin.qq.com';

const REDACTED = '***';

/**
 * 对 URL 的查询参数统一脱敏，避免 access_token / secret 等泄漏到日志。
 * @param {string} rawUrl
 * @returns {string}
 */
function redactUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl));
    if (parsed.username) parsed.username = REDACTED;
    if (parsed.password) parsed.password = REDACTED;
    const keys = [...new Set(parsed.searchParams.keys())];
    for (const key of keys) {
      parsed.searchParams.set(key, REDACTED);
    }
    return parsed.toString();
  } catch {
    return '[invalid-url]';
  }
}

/**
 * 对日志文本做兜底脱敏：抹掉已知密钥，以及文本里任何 URL 查询参数的值。
 * @param {unknown} text
 * @param {string[]} [secrets]
 * @returns {string}
 */
function sanitizeLogText(text, secrets = []) {
  let out = String(text === undefined || text === null ? '' : text);
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret) {
      out = out.split(secret).join(REDACTED);
    }
  }
  out = out.replace(/([?&][^=\s&"'<>]+)=([^&\s"'<>]*)/g, `$1=${REDACTED}`);
  return out;
}

/**
 * 使用 SHA-256 摘要 + timingSafeEqual 做常量时间比较，避免长度/时序泄漏。
 * @param {string} provided
 * @param {string} expected
 * @returns {boolean}
 */
function safeTokenEquals(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !provided || !expected) {
    return false;
  }
  const a = createHash('sha256').update(provided, 'utf8').digest();
  const b = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(a, b);
}

/**
 * 从请求头里解析 Bearer Token。
 * @param {string | string[] | undefined} headerValue
 * @returns {string}
 */
function extractBearerToken(headerValue) {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (typeof raw !== 'string') return '';
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return match ? match[1].trim() : '';
}

/**
 * 校验上游 URL：必须严格是 https://api.weixin.qq.com/<path>。
 * @param {unknown} rawUrl
 * @returns {{ ok: true, url: string } | { ok: false, error: string }}
 */
function validateUpstreamUrl(rawUrl) {
  const invalid = { ok: false, error: '非法 URL。只允许访问微信官方 API (api.weixin.qq.com)' };
  if (typeof rawUrl !== 'string' || !rawUrl) return invalid;
  if (!rawUrl.startsWith('https://api.weixin.qq.com/')) return invalid;

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return invalid;
  }
  if (parsed.protocol !== ALLOWED_UPSTREAM_PROTOCOL) return invalid;
  if (parsed.hostname.toLowerCase() !== ALLOWED_UPSTREAM_HOST) return invalid;
  if (parsed.port && parsed.port !== '443') return invalid;
  if (parsed.username || parsed.password) return invalid;
  return { ok: true, url: parsed.toString() };
}

/**
 * @param {number} status
 * @param {string} message
 * @returns {Error & { status?: number }}
 */
function createHttpError(status, message) {
  const error = /** @type {Error & { status?: number }} */ (new Error(message));
  error.status = status;
  return error;
}

/**
 * 读取 JSON 请求体，超过上限返回 413。
 * @param {import('node:http').IncomingMessage} req
 * @param {number} maxBytes
 * @returns {Promise<Record<string, any>>}
 */
function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const contentLength = Number(req.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      req.resume();
      reject(createHttpError(413, '请求体过大，最大支持 25MB'));
      return;
    }

    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const cleanup = () => {
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
    };

    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      req.resume();
      reject(error);
    };

    const onData = (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        fail(createHttpError(413, '请求体过大，最大支持 25MB'));
        return;
      }
      chunks.push(chunk);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({});
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        reject(createHttpError(400, '请求体不是合法的 JSON'));
        return;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        reject(createHttpError(400, '请求体必须是 JSON 对象'));
        return;
      }
      resolve(parsed);
    };

    const onError = () => {
      fail(createHttpError(400, '读取请求体失败'));
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
  });
}

/**
 * 发送 JSON 响应。
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {Record<string, any>} payload
 */
function sendJson(res, status, payload) {
  if (res.headersSent || res.writableEnded) return;
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
  };
  if (status === 413) {
    headers.Connection = 'close';
  }
  if (status === 204 || status === 304) {
    delete headers['Content-Type'];
    delete headers['Content-Length'];
    res.writeHead(status, headers);
    res.end();
    return;
  }
  res.writeHead(status, headers);
  res.end(body);
}

/**
 * 解析并校验 UPLOAD 请求体，构造原生 FormData。
 * @param {Record<string, any>} body
 * @returns {{ ok: true, formData: FormData } | { ok: false, error: string }}
 */
function buildUploadFormData(body) {
  const { fileData, fileName, mimeType, fieldName, extraFields } = body;
  if (typeof fileData !== 'string' || !fileData) {
    return { ok: false, error: '缺少二进制数据 fileData' };
  }

  const resolvedFieldName = fieldName === undefined || fieldName === null || fieldName === ''
    ? 'media'
    : String(fieldName);
  if (!/^[A-Za-z0-9_.-]+$/.test(resolvedFieldName)) {
    return { ok: false, error: '非法 fieldName' };
  }

  let buffer;
  try {
    buffer = Buffer.from(fileData, 'base64');
  } catch {
    return { ok: false, error: 'fileData 不是合法的 Base64 数据' };
  }
  if (!buffer || buffer.length === 0) {
    return { ok: false, error: 'fileData 不是合法的 Base64 数据' };
  }

  const safeFileName = (typeof fileName === 'string' && fileName
    ? fileName
    : 'file.bin').replace(/[\r\n"]/g, '_');
  const safeMimeType = (typeof mimeType === 'string' && mimeType
    ? mimeType
    : 'application/octet-stream').replace(/[\r\n]/g, '');

  const formData = new FormData();
  const blob = new Blob([buffer], { type: safeMimeType });
  formData.append(resolvedFieldName, blob, safeFileName);

  if (extraFields && typeof extraFields === 'object' && !Array.isArray(extraFields)) {
    for (const [key, value] of Object.entries(extraFields)) {
      if (value === undefined || value === null) continue;
      formData.append(key, typeof value === 'string' ? value : JSON.stringify(value));
    }
  }

  return { ok: true, formData };
}

/**
 * 构造上游 fetch 请求参数（不发起请求，便于测试）。
 * @param {Record<string, any>} body
 * @param {string} upstreamUrl
 * @param {AbortSignal} signal
 * @returns {{ ok: true, options: Record<string, any> } | { ok: false, error: string }}
 */
function buildUpstreamRequest(body, upstreamUrl, signal) {
  const rawMethod = body.method === undefined || body.method === null || body.method === ''
    ? 'GET'
    : body.method;
  const method = String(rawMethod).toUpperCase();

  if (method === 'UPLOAD') {
    const built = buildUploadFormData(body);
    if (!built.ok) return built;
    return {
      ok: true,
      options: {
        method: 'POST',
        body: built.formData,
        headers: { Accept: 'application/json' },
        redirect: 'manual',
        signal,
      },
    };
  }

  if (method === 'GET') {
    return {
      ok: true,
      options: {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'manual',
        signal,
      },
    };
  }

  if (method === 'POST') {
    const options = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      redirect: 'manual',
      signal,
    };
    if (body.data !== undefined) {
      options.body = JSON.stringify(body.data);
    }
    return { ok: true, options };
  }

  return { ok: false, error: `不支持的请求方法: ${method}` };
}

/**
 * 创建代理 HTTP Server（不自动 listen，便于测试注入 mock fetch 与临时端口）。
 * @param {{
 *   token?: string,
 *   fetchImpl?: typeof fetch,
 *   logger?: { info: (...args: any[]) => void, error: (...args: any[]) => void },
 *   maxBodyBytes?: number,
 *   upstreamTimeoutMs?: number,
 *   host?: string,
 *   port?: number,
 * }} [options]
 * @returns {import('node:http').Server}
 */
function createProxyServer(options = {}) {
  const token = typeof options.token === 'string' ? options.token.trim() : '';
  if (!token) {
    throw new Error('PROXY_TOKEN 不能为空：请通过环境变量或 options.token 配置访问令牌');
  }

  const fetchImpl = options.fetchImpl || fetch;
  const logger = options.logger || {
    info: (...args) => console.log(...args),
    error: (...args) => console.error(...args),
  };
  const maxBodyBytes = Number.isFinite(options.maxBodyBytes) && options.maxBodyBytes > 0
    ? Number(options.maxBodyBytes)
    : DEFAULT_BODY_LIMIT_BYTES;
  const upstreamTimeoutMs = Number.isFinite(options.upstreamTimeoutMs) && options.upstreamTimeoutMs > 0
    ? Number(options.upstreamTimeoutMs)
    : DEFAULT_UPSTREAM_TIMEOUT_MS;

  const logInfo = (message) => logger.info(sanitizeLogText(message, [token]));
  const logError = (message) => logger.error(sanitizeLogText(message, [token]));

  /**
   * 处理 /proxy 转发。
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   */
  async function handleProxy(req, res) {
    // 1. 鉴权：支持 ?token= 或 Authorization: Bearer
    let parsedRequestUrl;
    try {
      parsedRequestUrl = new URL(req.url || '/', 'http://localhost');
    } catch {
      sendJson(res, 400, { error: '请求 URL 非法' });
      return;
    }
    const queryToken = parsedRequestUrl.searchParams.get('token') || '';
    const bearerToken = extractBearerToken(req.headers.authorization);

    if (!queryToken && !bearerToken) {
      sendJson(res, 401, { error: '未授权：缺少访问令牌（请通过 ?token= 或 Authorization: Bearer 提供）' });
      return;
    }
    const authorized = (queryToken && safeTokenEquals(queryToken, token))
      || (bearerToken && safeTokenEquals(bearerToken, token));
    if (!authorized) {
      logInfo(`[wechat-proxy] 拒绝无效令牌 path=${parsedRequestUrl.pathname} ip=${req.socket.remoteAddress || '-'}`);
      sendJson(res, 403, { error: 'Token 无效' });
      return;
    }

    // 2. 解析请求体（25MB 上限）
    let body;
    try {
      body = await readJsonBody(req, maxBodyBytes);
    } catch (error) {
      const status = Number(error && error.status) || 400;
      sendJson(res, status, { error: error.message || '读取请求体失败' });
      return;
    }

    // 3. 上游地址白名单校验
    const urlCheck = validateUpstreamUrl(body.url);
    if (!urlCheck.ok) {
      sendJson(res, 400, { error: urlCheck.error });
      return;
    }
    const upstreamUrl = urlCheck.url;

    const startedAt = Date.now();
    const controller = new AbortController();
    const timeoutTimer = setTimeout(() => controller.abort(), upstreamTimeoutMs);

    try {
      const requestPlan = buildUpstreamRequest(body, upstreamUrl, controller.signal);
      if (!requestPlan.ok) {
        sendJson(res, 400, { error: requestPlan.error });
        return;
      }

      const response = await fetchImpl(upstreamUrl, requestPlan.options);
      const responseText = await response.text();
      let result;
      try {
        result = responseText ? JSON.parse(responseText) : {};
      } catch {
        logError(`[wechat-proxy] 上游返回非 JSON status=${response.status} upstream=${redactUrl(upstreamUrl)}`);
        sendJson(res, 502, { error: '微信服务器返回了非 JSON 格式响应' });
        return;
      }

      logInfo(
        `[wechat-proxy] ${requestPlan.options.method} ${redactUrl(upstreamUrl)} status=${response.status} ms=${Date.now() - startedAt}`
      );
      sendJson(res, response.status, result);
    } catch (error) {
      const aborted = Boolean(controller.signal.aborted);
      const reason = error && error.message ? error.message : String(error);
      logError(
        `[wechat-proxy] 转发失败 ${aborted ? '(timeout)' : ''} upstream=${redactUrl(upstreamUrl)} reason=${sanitizeLogText(reason, [token])}`
      );
      if (aborted) {
        sendJson(res, 504, { error: '代理请求微信服务器超时，请稍后重试' });
      } else {
        sendJson(res, 500, { error: '代理中转请求失败，请稍后重试' });
      }
    } finally {
      clearTimeout(timeoutTimer);
    }
  }

  const server = http.createServer((req, res) => {
    // 公共响应头（与 server/app.js 的 CORS 行为一致）
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Client-Id');

    const method = String(req.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    let pathname;
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      sendJson(res, 400, { error: '请求 URL 非法' });
      return;
    }

    if (pathname === '/healthz') {
      if (method !== 'GET' && method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD, OPTIONS');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/proxy') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST, OPTIONS');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      handleProxy(req, res).catch((error) => {
        logError(`[wechat-proxy] 未捕获异常: ${sanitizeLogText(error && error.message, [token])}`);
        sendJson(res, 500, { error: '代理服务内部错误' });
      });
      return;
    }

    sendJson(res, 404, { error: 'Not Found' });
  });

  return server;
}

/**
 * 从环境变量启动服务。
 */
function startFromEnv() {
  const rawToken = process.env.PROXY_TOKEN;
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!token) {
    console.error('[wechat-proxy] 拒绝启动：环境变量 PROXY_TOKEN 为空。请在 /etc/wechat-proxy.env 中设置后重试。');
    process.exit(1);
  }

  const rawPort = process.env.PORT;
  const port = rawPort === undefined || rawPort === '' ? DEFAULT_PORT : Number(rawPort);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    console.error(`[wechat-proxy] 拒绝启动：PORT 非法 (${String(rawPort)})`);
    process.exit(1);
  }

  const host = process.env.HOST || DEFAULT_HOST;
  const server = createProxyServer({ token, host, port });

  server.on('error', (error) => {
    console.error(`[wechat-proxy] 服务启动失败: ${sanitizeLogText(error && error.message, [token])}`);
  });

  server.listen(port, host, () => {
    console.log(`[wechat-proxy] 微信中转代理已启动，正在监听 http://${host}:${port}`);
    console.log('[wechat-proxy] 路由: POST /proxy（需 token），GET /healthz');
  });

  const shutdown = (signal) => {
    console.log(`[wechat-proxy] 收到 ${signal}，正在关闭服务...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  startFromEnv();
}

module.exports = {
  ALLOWED_UPSTREAM_HOST,
  DEFAULT_BODY_LIMIT_BYTES,
  DEFAULT_PORT,
  buildUpstreamRequest,
  createProxyServer,
  redactUrl,
  sanitizeLogText,
  startFromEnv,
  validateUpstreamUrl,
};
