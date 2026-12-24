# 微信公众号 API 自建中转代理部署指南（腾讯云 + 宝塔面板）

本目录提供一套**单文件、零第三方依赖**的微信公众号 API 中转代理，适用于 Obsidian「Wechat Converter / Dumpling WeChat Converter」插件的 **API 代理地址（proxyUrl）** 配置。代理部署在腾讯云服务器上，通过宝塔 Nginx 反向代理并启用 HTTPS，用于解决本机 IP 漂移导致公众号 IP 白名单校验失败的问题。

## 目录文件说明

| 文件 | 作用 |
| --- | --- |
| `proxy-server.js` | 代理服务主程序，Node.js >= 18，零第三方依赖，监听 `127.0.0.1:31337`（`PORT` 可改） |
| `wechat-proxy.service` | systemd 服务单元，配置 `Restart=always` 与 `EnvironmentFile=/etc/wechat-proxy.env` |
| `wechat-proxy.env.example` | 环境变量示例，包含 `PROXY_TOKEN=` 与 `PORT=31337` |
| `nginx-baota.conf` | 宝塔 Nginx `server` 配置片段（443 SSL + 反向代理 + 仅放行 `/proxy`、`/healthz`） |
| `proxy-server.test.js` | `node:test` 单元测试，使用本地 mock 上游验证鉴权、白名单、JSON/UPLOAD 转发与 25MB 限制 |
| `README.md` | 本部署文档 |

## 安全说明（务必先读）

- **代理不保存任何 AppSecret / access_token**。插件把请求以 JSON 发给代理，代理仅在内存中转发到 `https://api.weixin.qq.com/*`，不落盘、不写数据库、不记录密钥。
- 代理只允许转发到 `https://api.weixin.qq.com/`，其他域名、http、非 443 端口、带用户名密码的 URL 一律返回 `400`。
- 端口 `31337` 只监听 `127.0.0.1`，公网只通过 Nginx 的 HTTPS `443` 暴露 `/proxy` 与 `/healthz`，其余路径返回 `404`。
- 日志会对 URL 查询参数统一脱敏（`?access_token=***`、`&secret=***`），同时抹掉 `PROXY_TOKEN` 明文；Nginx 侧对 `/proxy` 关闭了 `access_log`，避免 token 进入访问日志。
- 插件端 `validateProxyUrl` 强制要求 `https://`，**HTTP 地址会被插件直接拒绝**，因此必须为域名配置 SSL 证书。

---

## 部署步骤

以下步骤以腾讯云服务器公网 IP `42.193.100.176`、已安装宝塔面板（aaPanel）与 Nginx、域名 `<domain>` 为例。请把 `<domain>` 替换为你的实际域名（例如 `wxproxy.example.com`），并提前把该域名解析到 `42.193.100.176`。

### 1. 准备目录与文件

登录服务器（宝塔终端或 SSH），创建运行用户与目录：

```bash
useradd --system --no-create-home --shell /usr/sbin/nologin wechat-proxy || true
mkdir -p /opt/wechat-proxy
```

把本目录中的 `proxy-server.js` 上传到 `/opt/wechat-proxy/`（可用宝塔「文件」上传，或本地 `scp`）：

```bash
scp deploy/wechat-proxy/proxy-server.js root@42.193.100.176:/opt/wechat-proxy/
```

确认服务器 Node.js 版本 >= 18：

```bash
node -v
```

> 宝塔「软件商店 -> Node.js 版本管理器」可安装 Node 18/20/22，安装后确认 `which node` 路径与 systemd 文件中的 `/usr/bin/node` 一致；若不同（如 `/www/server/nodejs/v20.x.x/bin/node`），请修改 `wechat-proxy.service` 的 `ExecStart`。

### 2. 配置环境变量与 Token

生成一个随机 Token（建议至少 32 位）：

```bash
openssl rand -hex 32
```

创建 `/etc/wechat-proxy.env`：

```bash
cp deploy/wechat-proxy/wechat-proxy.env.example /etc/wechat-proxy.env
vi /etc/wechat-proxy.env
```

填入示例：

```dotenv
PROXY_TOKEN=把刚才生成的随机字符串粘贴到这里
PORT=31337
```

设置权限（仅 root 可读）：

```bash
chmod 600 /etc/wechat-proxy.env
chown root:root /etc/wechat-proxy.env
```

> `PROXY_TOKEN` 为空时 `proxy-server.js` 会打印错误并直接退出（exit 1），systemd 会反复重启直到你修正配置。

### 3. 用 systemd 启动代理

上传并安装服务文件：

```bash
cp deploy/wechat-proxy/wechat-proxy.service /etc/systemd/system/wechat-proxy.service
systemctl daemon-reload
systemctl enable --now wechat-proxy
systemctl status wechat-proxy --no-pager
```

本机自检（不需要经过 Nginx）：

```bash
curl -s http://127.0.0.1:31337/healthz
# 期望输出：{"ok":true}

journalctl -u wechat-proxy -n 50 --no-pager
```

如需确认 `PROXY_TOKEN` 生效且日志脱敏，可在 `/etc/wechat-proxy.env` 改写后 `systemctl restart wechat-proxy` 再查看日志。

### 4. 宝塔建站 + Nginx 反向代理 + SSL 证书

1. 打开宝塔面板，进入 **网站 -> 添加站点**，域名填写 `<domain>`（例如 `wxproxy.example.com`），PHP 版本选择「纯静态」，根目录可留空或新建一个空目录（本代理只走反向代理，不需要站点目录里放任何文件）。
2. 进入该站点 **设置 -> SSL -> Let's Encrypt**，勾选域名，点击「申请」自动签发证书（或使用已有证书上传）。宝塔会把证书放到：
   - `/www/server/panel/vhost/cert/<domain>/fullchain.pem`
   - `/www/server/panel/vhost/cert/<domain>/privkey.pem`
3. 进入站点 **设置 -> 配置文件**，把 `deploy/wechat-proxy/nginx-baota.conf` 的内容合并/替换进站点 `server` 块：
   - 将 `server_name <domain>;` 改为你的域名；
   - 确认 `ssl_certificate` / `ssl_certificate_key` 路径与宝塔实际证书路径一致；
   - 关键配置（已在文件中配置好）：`client_max_body_size 30m;`、`proxy_read_timeout 120s;`、`proxy_pass http://127.0.0.1:31337;`（**末尾不要带 `/proxy`**，否则会丢掉 `/proxy?token=...` 的原始 URI 与 token 查询参数）、`proxy_set_header X-Client-Id $http_x_client_id;`。
4. 保存后检查并重载 Nginx：

```bash
nginx -t && nginx -s reload
```

> 注意：`nginx-baota.conf` 中 `proxy_pass http://127.0.0.1:31337;` 直接透传客户端请求 URI，因此插件访问的 `/proxy?token=...` 会原样交给代理程序；其他路径（除 `/healthz`）在 Nginx 层直接 `return 404`。如果宝塔站点配置已自带 `listen 443 ssl` 与证书配置，请只合并 `location` 块与 `client_max_body_size`，避免重复监听报错。

### 5. 腾讯云安全组放行 443

进入 **腾讯云控制台 -> 云服务器 -> 安全组 -> 入站规则**，添加规则：

- 协议端口：`TCP:443`
- 来源：`0.0.0.0/0`（或按需限制来源 IP 段）
- 策略：允许
- 备注：微信 API 代理 HTTPS

若宝塔面板开启了系统防火墙（firewalld/ufw），同样需要放行 443；`31337` **不要**放行到公网。

### 6. 把服务器公网 IP 加入公众号 IP 白名单

微信官方要求调用 API 的服务器 IP 在白名单中，否则微信会返回 `errcode: 40164`（invalid ip）。请把这个代理服务器的公网 IP 加入白名单：

- 本示例服务器公网 IP：`42.193.100.176`
- 操作路径：登录 [微信公众平台](https://mp.weixin.qq.com/) -> **设置与开发 -> 基本配置 -> IP 白名单 -> 修改**，把 `42.193.100.176` 添加进去（多个 IP 用换行或英文逗号分隔），保存后由管理员扫码确认。

> 如果你的服务器公网 IP 不是 `42.193.100.176`，请以腾讯云控制台显示的公网 IP 为准，把实际公网 IP 加入公众号白名单。

### 7. 在 Obsidian 插件中填写代理地址

打开 Obsidian -> 设置 -> 本插件（Wechat Converter / Dumpling WeChat Converter）-> **微信设置 -> API 网络代理 -> API 代理地址**，填写：

```text
https://<domain>/proxy?token=<PROXY_TOKEN>
```

例如：

```text
https://wxproxy.example.com/proxy?token=你设置的PROXY_TOKEN
```

注意：

- 必须是 `https://` 开头，且不能有多余空格。
- 如果同时配置了 `clientId`，插件会自动通过 `X-Client-Id` 请求头带给代理与上游（代理会透传该请求头）。
- 代理程序同时支持 `Authorization: Bearer <PROXY_TOKEN>` 方式鉴权，便于用 curl 或其它客户端验证。

---

## 验证

### 1. 健康检查（服务器本机或经 Nginx）

```bash
curl -i http://127.0.0.1:31337/healthz
# 期望：HTTP/1.1 200 OK  {"ok":true}

curl -i https://<domain>/healthz
# 若 Nginx 配置了仅本机 allow，则公网访问会返回 403，属正常；可在服务器上 curl 本机验证
```

### 2. 用 curl 验证代理转发（不暴露真实 AppSecret）

在服务器或本地执行（把 `<domain>` 与 `<PROXY_TOKEN>` 替换为实际值）：

```bash
curl -sS -X POST "https://<domain>/proxy?token=<PROXY_TOKEN>" \
  -H "Content-Type: application/json" \
  -H "X-Client-Id: curl-test" \
  -d '{"url":"https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=YOUR_APPID&secret=YOUR_APPSECRET","method":"GET"}'
```

- 正常时返回微信 JSON，例如 `{"access_token":"...","expires_in":7200}`；如果 AppID/AppSecret 是占位符，微信会返回 `{"errcode":40013,"errmsg":"invalid appid..."}` 之类的 JSON，这也说明代理链路已通。
- 验证鉴权拦截：

```bash
curl -i -X POST "https://<domain>/proxy" -H "Content-Type: application/json" -d '{"url":"https://api.weixin.qq.com/cgi-bin/token","method":"GET"}'
# 期望：401 {"error":"未授权：缺少访问令牌（请通过 ?token= 或 Authorization: Bearer 提供）"}

curl -i -X POST "https://<domain>/proxy?token=wrong" -H "Content-Type: application/json" -d '{"url":"https://api.weixin.qq.com/cgi-bin/token","method":"GET"}'
# 期望：403 {"error":"Token 无效"}
```

- 验证 URL 白名单拦截：

```bash
curl -i -X POST "https://<domain>/proxy?token=<PROXY_TOKEN>" -H "Content-Type: application/json" -d '{"url":"https://evil.example/steal","method":"GET"}'
# 期望：400 {"error":"非法 URL。只允许访问微信官方 API (api.weixin.qq.com)"}
```

### 3. 运行本地单元测试（开发机）

在仓库根目录执行，无需联网、不会请求真实微信接口：

```bash
node --test deploy/wechat-proxy/proxy-server.test.js
```

---

## 故障排查

| 现象 | 可能原因 | 处理方式 |
| --- | --- | --- |
| 插件提示 `Security Error: Insecure HTTP proxy blocked` | 代理地址写成了 `http://` | 改成 `https://<domain>/proxy?token=...`，并确认 SSL 证书有效 |
| `curl https://<domain>/healthz` 返回 403 | `nginx-baota.conf` 中 `/healthz` 设置了仅本机 allow | 属安全默认值；在服务器上执行 `curl http://127.0.0.1:31337/healthz`，或按需调整 `allow/deny` |
| 访问 `/proxy` 返回 404（Nginx 返回，不是 JSON） | `location = /proxy` 未生效，或 `proxy_pass` 后误加了 `/proxy` 路径导致 URI 被改写 | 检查 Nginx 配置：`location = /proxy { proxy_pass http://127.0.0.1:31337; }`，不要写成 `http://127.0.0.1:31337/proxy`；执行 `nginx -t && nginx -s reload` |
| 返回 `401 未授权：缺少访问令牌` | 代理地址漏了 `?token=...`，或 Nginx 配置把查询串截断 | 确认插件里填的是完整 `https://<domain>/proxy?token=...`，并确认 Nginx 没有做 rewrite 丢掉 query string |
| 返回 `403 Token 无效` | `PROXY_TOKEN` 不一致（环境变量未生效或复制带空格） | 在服务器上 `cat /etc/wechat-proxy.env` 核对；修改后 `systemctl restart wechat-proxy`；注意 `/etc/wechat-proxy.env` 不要有多余引号或空格 |
| `systemctl status wechat-proxy` 显示 `status=1`，日志提示 `PROXY_TOKEN 为空` | `/etc/wechat-proxy.env` 未设置 `PROXY_TOKEN` 或文件路径不对 | 检查 `EnvironmentFile=/etc/wechat-proxy.env` 存在且首行不是 BOM；用 `journalctl -u wechat-proxy -n 100 --no-pager` 查看 |
| `wechat-proxy.service` 启动失败 `ExecStart` 路径不存在 | 服务器 Node 不在 `/usr/bin/node` | `which node` 查实际路径，修改 `ExecStart=` 后 `systemctl daemon-reload && systemctl restart wechat-proxy` |
| 微信返回 `errcode: 40164`（invalid ip） | 服务器公网 IP 未加入公众号 IP 白名单 | 把 `42.193.100.176`（或实际公网 IP）加入微信公众平台「基本配置 -> IP 白名单」并保存确认 |
| 微信返回 `errcode: 40013 / 40125`（invalid appid/secret） | AppID 或 AppSecret 填错 | 在插件「微信设置」中重新核对公众号的 AppID 与 AppSecret（代理本身不保存 AppSecret） |
| 上传大图/视频失败，Nginx 返回 `413 Request Entity Too Large` | Nginx `client_max_body_size` 过小 | 确认在站点 `server` 或 `location` 中设置了 `client_max_body_size 30m;`（代理程序自身 JSON 上限为 25MB） |
| 上传大图/视频超时或 Nginx 返回 504 | `proxy_read_timeout` 太短，或代理到上游超时（默认 120s） | 确认 `proxy_read_timeout 120s;`、`proxy_send_timeout 120s;`，必要时同步调大；检查服务器到 `api.weixin.qq.com` 的网络与出海带宽 |
| 日志中出现 `?token=***` / `?access_token=***` | 正常现象，说明脱敏生效 | 无需处理；如要确认服务状态，请使用 `journalctl -u wechat-proxy -f` |
| 修改了 `proxy-server.js` 不生效 | 未重启服务 | 执行 `systemctl restart wechat-proxy` |
| 宝塔重载 Nginx 报 `duplicate listen 443` 或证书路径不存在 | 站点配置里已自带 `listen 443 ssl` / 证书路径未替换 | 只把 `location` 与 `client_max_body_size` 合并进已有 `server` 块；证书路径以宝塔站点 SSL 页面显示的为准 |

## 运行方式与协议对照

代理完全兼容仓库 `server/app.js` 的协议：

- 入口：`POST /proxy?token=<PROXY_TOKEN>` 或 `POST /proxy` + `Authorization: Bearer <PROXY_TOKEN>`；健康检查：`GET /healthz`。
- 请求体（JSON，最大 25MB）：
  ```json
  {
    "url": "https://api.weixin.qq.com/...",
    "method": "GET | POST | UPLOAD",
    "data": {},
    "fileData": "base64...",
    "fileName": "video.mp4",
    "mimeType": "video/mp4",
    "fieldName": "media",
    "extraFields": { "description": "{...}" }
  }
  ```
- 转发规则：`GET` 直接请求微信 URL；`POST` 将 `data` 以 `application/json` 发送；`UPLOAD` 把 `fileData` base64 还原为二进制，按 `fieldName`（默认 `media`）、`fileName`、`mimeType` 构造 `multipart/form-data`，并把 `extraFields` 作为普通表单字段一并提交。
- 响应：原样回传微信返回的 JSON 及其 HTTP 状态码；上游返回非 JSON 时返回 `502 {"error":"微信服务器返回了非 JSON 格式响应"}`；网络异常返回 `500`；上游超时（默认 120s）返回 `504`。
- 错误响应均为 JSON：`401`（缺少令牌）、`403`（令牌错误）、`400`（非法 URL / 非法请求体 / 缺少 `fileData` / 不支持的 method）、`413`（请求体超过 25MB）、`404`（未知路径）、`405`（方法不允许）。
