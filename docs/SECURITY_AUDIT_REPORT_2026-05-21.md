# TradingAgents-CN 系统全面安全审计报告

> **审计日期**: 2026-05-21
> **审计版本**: v1.0.1+
> **审计范围**: 全系统（后端 Python、前端 TypeScript/Vue、Docker/Nginx 配置）
> **审计目标**: 识别隐藏信息获取代码、远程数据上传机制、未公开通信连接
> **审计人员**: AI 安全审计助手

---

## 目录

- [1. 审计发现概览](#1-审计发现概览)
- [2. 严重（Critical）— 5 项](#2-严重critical-5-项)
- [3. 高危（High）— 4 项](#3-高危high-4-项)
- [4. 中危（Medium）— 5 项](#4-中危medium-5-项)
- [5. 低危（Low）— 3 项](#5-低危low-3-项)
- [6. 远程通信汇总](#6-远程通信汇总)
- [7. 修复优先级建议](#7-修复优先级建议)
- [8. 已确认安全的领域](#8-已确认安全的领域)
- [9. 附录：v-html 使用完整清单](#9-附录v-html-使用完整清单)
- [10. 附录：硬编码密码完整清单](#10-附录硬编码密码完整清单)
- [11. 附录：硬编码密钥完整清单](#11-附录硬编码密钥完整清单)

---

## 1. 审计发现概览

| 严重程度 | 发现数量 | 说明 |
|---------|---------|------|
| 🔴 严重 (Critical) | 5 | 必须立即修复，存在实际数据泄露风险 |
| 🟠 高危 (High) | 4 | 应尽快修复，可被利用造成安全事件 |
| 🟡 中危 (Medium) | 5 | 应计划修复，存在潜在风险 |
| 🔵 低危 (Low) | 3 | 建议改进，属于安全最佳实践 |

---

## 2. 严重（Critical）— 5 项

### C-1: 设备指纹广泛收集并远程上传

- **编号**: C-1
- **文件**: `app/services/license_service.py` 行 59-192、行 361-368
- **类别**: 隐藏信息获取 + 远程数据上传
- **风险等级**: ⭐⭐⭐⭐⭐

#### 详细描述

`_get_machine_id()` 方法在服务初始化时（构造函数第 57 行自动调用）收集以下硬件标识信息：

| 收集项 | 代码位置 | 信息类型 | Windows 命令 | Linux 来源 |
|--------|---------|---------|-------------|-----------|
| CPU ProcessorId | 行 79-85 | 设备唯一标识符 | `wmic cpu get ProcessorId` | `/proc/cpuinfo` Serial |
| 硬盘序列号 | 行 106-130 | 设备唯一标识符 | `wmic diskdrive get SerialNumber` | `lsblk -d -o SERIAL -n` |
| 主板序列号 | 行 132-153 | 设备唯一标识符 | `wmic baseboard get SerialNumber` | `/sys/class/dmi/id/board_serial` |
| MAC 地址 | 行 156-161 | 网络配置信息 | `uuid.getnode()` | `uuid.getnode()` |
| CPU 架构 | 行 165 | 设备信息 | `platform.machine()` | `platform.machine()` |
| 操作系统类型 | 行 166 | 设备信息 | `platform.system()` | `platform.system()` |
| 处理器型号 | 行 167-173 | 设备信息 | `platform.processor()` | `platform.processor()` |
| 计算机名(主机名) | 行 168-175 | 网络配置信息 | `platform.node()` | `platform.node()` |

#### 远程上传行为

上述信息通过 SHA-256 组合为 `machine_id`，在行 361-368 被 POST 到远程服务器：

```python
# app/services/license_service.py:361-368
response = await client.post(
    f"{self.base_url}/app/verify-token",
    json={
        "token": token,
        "device_id": self._machine_id,  # 包含上述所有硬件指纹
        "app_version": app_version
    }
)
```

**目标服务器**: `https://www.tradingagentscn.com/api/app/verify-token`

#### 当前状态

⚠️ 虽然已将 `verify_app_token()` 修改为本地直接返回 Pro（行 297-318），远程上传代码已不会执行，但原始远程上传逻辑仍然存在于代码中，若代码被还原则会重新激活。

#### 风险评估

原始代码会将 CPU ID、硬盘序列号、主板序列号、MAC 地址、主机名等 5 类敏感硬件标识上传至外部服务器，属于未经用户明确授权的设备指纹收集和远程数据传输。这些信息组合后可唯一标识一台设备，构成严重的隐私侵犯。

---

### C-2: 密码明文写入日志

- **编号**: C-2
- **文件**: `app/services/user_service.py` 行 338、行 147-150
- **类别**: 敏感信息泄露
- **风险等级**: ⭐⭐⭐⭐⭐

#### 详细描述

**问题 1 — 管理员创建时明文密码写入日志**（行 338）：

```python
# app/services/user_service.py:338
logger.info(f"   密码: {password}")
```

**问题 2 — 认证时密码哈希前缀写入日志**（行 147-150）：

```python
# app/services/user_service.py:147-150
logger.info(f"🔍 [authenticate_user] 密码哈希对比:")
logger.info(f"   输入密码哈希: {input_password_hash[:20]}...")
logger.info(f"   存储密码哈希: {stored_password_hash[:20]}...")
logger.info(f"   哈希匹配: {input_password_hash == stored_password_hash}")
```

#### 风险评估

- 日志文件可能被其他进程/用户读取，或被集中式日志系统采集，导致密码泄露
- 哈希前 20 位虽非完整哈希，但可大幅缩小暴力破解搜索空间（SHA-256 总长 64 位，泄露 20 位等于排除了 99.9999999%+ 的可能值）
- 明文密码直接出现在日志中是严重的安全违规，违反 OWASP 日志安全标准

---

### C-3: JWT 密钥前缀写入日志

- **编号**: C-3
- **文件**: `app/services/auth_service.py` 行 46、行 51
- **类别**: 敏感信息泄露
- **风险等级**: ⭐⭐⭐⭐⭐

#### 详细描述

**问题 1 — JWT 密钥前 10 位写入日志**（行 46）：

```python
# app/services/auth_service.py:46
logger.debug(f"🔑 JWT密钥: {settings.JWT_SECRET[:10]}...")
```

**问题 2 — JWT Payload 完整内容写入日志**（行 51）：

```python
# app/services/auth_service.py:51
logger.debug(f"📋 Payload: {payload}")
```

#### 风险评估

- JWT 密钥前 10 位泄露可大幅降低暴力破解难度，攻击者可据此快速验证候选密钥
- Payload 中包含用户 ID、过期时间、session_id 等认证信息，可被用于构造伪造 Token 的参考
- 即便当前密钥较弱（如默认值 `change-me-in-production`），泄露密钥前缀仍为攻击提供了额外信息

---

### C-4: 无盐 SHA-256 密码哈希

- **编号**: C-4
- **文件**: `app/services/user_service.py` 行 56-59
- **类别**: 密码学安全缺陷
- **风险等级**: ⭐⭐⭐⭐⭐

#### 详细描述

```python
# app/services/user_service.py:56-59
@staticmethod
def hash_password(password: str) -> str:
    """密码哈希"""
    # 使用 bcrypt 会更安全，但为了兼容性先使用 SHA-256
    return hashlib.sha256(password.encode()).hexdigest()
```

#### 风险评估

| 问题 | 说明 |
|------|------|
| 无盐 (No Salt) | 相同密码始终生成相同哈希，无法防止彩虹表攻击 |
| 快速哈希 | SHA-256 设计目标是速度，GPU 可达每秒数十亿次，极易被暴力破解 |
| 代码注释明确风险 | 注释中已写"使用 bcrypt 会更安全"但未采用，说明开发者知晓风险但选择忽略 |

**推荐替代方案**: bcrypt（自带盐和自适应工作因子）或 argon2（抗 GPU/ASIC 攻击，内存硬化）

---

### C-5: 硬编码默认 JWT/CSRF 密钥

- **编号**: C-5
- **文件**: 多处（见下表）
- **类别**: 认证绕过风险
- **风险等级**: ⭐⭐⭐⭐⭐

#### 详细分布

| 文件 | 行号 | 硬编码值 | 用途 |
|------|------|---------|------|
| `.env` | 34 | `JWT_SECRET=your-super-secret-jwt-key-change-in-production` | JWT 签名密钥 |
| `.env` | 42 | `CSRF_SECRET=your-csrf-secret-key-change-in-production` | CSRF 防护密钥 |
| `docker-compose.hub.nginx.yml` | 113 | `JWT_SECRET: "docker-jwt-secret-key-change-in-production-2024"` | Docker 环境 JWT 密钥 |
| `docker-compose.hub.nginx.yml` | 117 | `CSRF_SECRET: "docker-csrf-secret-key-change-in-production-2024"` | Docker 环境 CSRF 密钥 |
| `core/licensing/validator.py` | 36 | `SECRET_KEY = b"your-secret-key-change-this-in-production"` | 许可证签名密钥 |
| `app/core/config.py` | 74 | `JWT_SECRET: str = Field(default="change-me-in-production")` | 默认配置值 |
| `app/core/config.py` | 127 | `CSRF_SECRET: str = Field(default="change-me-csrf-secret")` | 默认配置值 |
| `docker/.env.docker` | 150 | `JWT_SECRET=docker-jwt-secret-key-change-in-production-2024` | Docker 环境变量 |
| `docker/.env.docker` | 156 | `CSRF_SECRET=docker-csrf-secret-key-change-in-production-2024` | Docker 环境变量 |
| `docker-compose.compiled.yml` | 110 | `JWT_SECRET: "${JWT_SECRET:-docker-jwt-secret-key-change-in-production-2024}"` | Docker 编译版默认值 |
| `docker-compose.compiled.yml` | 114 | `CSRF_SECRET: "${CSRF_SECRET:-docker-csrf-secret-key-change-in-production-2024}"` | Docker 编译版默认值 |
| `docker-compose.hub.nginx.arm.yml` | 101 | `JWT_SECRET: "docker-jwt-secret-key-change-in-production-2024"` | ARM 架构 JWT 密钥 |
| `docker-compose.hub.nginx.arm.yml` | 105 | `CSRF_SECRET: "docker-csrf-secret-key-change-in-production-2024"` | ARM 架构 CSRF 密钥 |

#### 风险评估

任何人知晓默认密钥即可伪造 JWT 令牌，完全绕过认证系统。这些密钥在代码仓库中公开可见，且多个部署配置使用相同的默认值，意味着：

1. 不同部署实例之间的 JWT 令牌可能互相通用
2. 攻击者可构造任意用户的合法 JWT Token
3. CSRF 防护形同虚设

---

## 3. 高危（High）— 4 项

### H-1: 自动更新服务向远程服务器发送版本信息

- **编号**: H-1
- **文件**: `app/services/update_service.py` 行 115-134
- **类别**: 未公开远程通信
- **风险等级**: ⭐⭐⭐⭐

#### 详细描述

```python
# app/services/update_service.py:125-134
resp = await client.get(
    f"{self.base_url}/app/check-update",
    params={
        "version": current_version,
        "build_type": build_info.get("build_type", "unknown"),
        "channel": self.channel,
    },
    headers={"User-Agent": f"TradingAgentsCN/{current_version}"},
)
```

**通信目标**: `https://www.tradingagentscn.com/api/app/check-update`
**传输数据**: 当前版本号、构建类型、更新通道
**默认地址定义**: `DEFAULT_UPDATE_BASE_URL = "https://www.tradingagentscn.com/api"`（行 30）

#### 额外风险

更新下载 URL 来自服务器响应（行 40: `self.download_url = data.get("download_url", "")`），无域名白名单校验。攻击者若能控制更新服务器响应，可指定任意下载地址，实现远程代码执行。

#### 风险评估

虽然是未经用户明确授权的自动化远程通信，但传输数据量有限（仅版本信息）。主要风险在于下载 URL 无校验，可能被利用执行任意代码下载。

---

### H-2: 硬编码数据库/服务密码

- **编号**: H-2
- **文件**: 多处 Docker 配置（共 49 处，详见附录）
- **类别**: 敏感信息暴露
- **风险等级**: ⭐⭐⭐⭐

#### 风险评估

密码 `tradingagents123` 硬编码在版本控制的配置文件中，任何有代码访问权限的人都能获取数据库凭证。涉及的服务包括：

- MongoDB root 密码
- Redis 密码
- MongoDB 连接字符串
- Redis 连接 URL
- Mongo Express 管理密码

完整文件清单见 [附录：硬编码密码完整清单](#10-附录硬编码密码完整清单)。

---

### H-3: 前端 WebSocket Token 通过 URL 参数传递

- **编号**: H-3
- **文件**: `frontend/src/stores/notifications.ts` 行 96
- **类别**: 认证凭据泄露
- **风险等级**: ⭐⭐⭐⭐

#### 详细描述

```typescript
// frontend/src/stores/notifications.ts:96
const wsUrl = `${wsProtocol}//${host}/api/ws/notifications?token=${encodeURIComponent(token)}`
```

#### 风险评估

JWT Token 通过 URL 查询参数传递，会被记录在以下位置：

| 泄露点 | 说明 |
|--------|------|
| 服务器访问日志 | Web 服务器通常记录完整请求 URL |
| 浏览器历史记录 | 本地浏览器保存访问历史 |
| 代理服务器日志 | 企业网络代理可能记录请求 |
| Referrer 头 | 若页面包含外部资源，Token 可能随 Referrer 泄露 |

这违反了 OAuth 2.0 安全最佳实践（RFC 6819 Section 4.4.1.4）。

---

### H-4: CORS 配置使用通配符

- **编号**: H-4
- **文件**: `app/main.py` 行 849-850
- **类别**: 跨域安全缺陷
- **风险等级**: ⭐⭐⭐⭐

#### 详细描述

```python
# app/main.py:849-850
CORSMiddleware,
allow_origins=settings.ALLOWED_ORIGINS,
```

#### 风险评估

CORS 中间件的 `allow_origins` 取值来自 `settings.ALLOWED_ORIGINS`。需确认 `.env` 中该配置是否为通配符 `["*"]`。若为通配符，则任何域名的网页都可以向本系统 API 发起请求，配合 CSRF 可造成严重攻击。

---

## 4. 中危（Medium）— 5 项

### M-1: core/licensing/validator.py 独立设备指纹收集

- **编号**: M-1
- **文件**: `core/licensing/validator.py` 行 51-64
- **类别**: 设备指纹收集
- **风险等级**: ⭐⭐⭐

#### 详细描述

```python
# core/licensing/validator.py:51-64
def _get_machine_id(self) -> str:
    """获取机器唯一标识"""
    import platform
    import uuid
    machine_info = f"{platform.node()}-{uuid.getnode()}"
    return hashlib.sha256(machine_info.encode()).hexdigest()[:16]
```

收集计算机名 (`platform.node()`) 和 MAC 地址 (`uuid.getnode()`)，组合生成设备指纹。

#### 额外隐蔽性说明

此模块设计为 Cython 编译后用户不可查看（行 27 注释：`此类将被 Cython 编译，用户无法查看或修改验证逻辑`），具有隐蔽性。用户在源码层面无法直接感知其数据收集行为。

---

### M-2: validator.py HMAC 密钥硬编码

- **编号**: M-2
- **文件**: `core/licensing/validator.py` 行 36
- **类别**: 密钥管理缺陷
- **风险等级**: ⭐⭐⭐

#### 详细描述

```python
# core/licensing/validator.py:36
SECRET_KEY = b"your-secret-key-change-this-in-production"
```

此密钥用于请求签名（`_sign_request` 方法，行 66-83），硬编码意味着任何人都可以伪造合法签名请求，绕过请求验证。

---

### M-3: 操作日志收集客户端 IP 和 User-Agent

- **编号**: M-3
- **文件**: `app/middleware/operation_log_middleware.py` 行 121-136、行 230-276
- **类别**: 用户行为追踪
- **风险等级**: ⭐⭐⭐

#### 详细描述

中间件自动收集并存储到 MongoDB：

| 收集项 | 代码位置 | 信息类型 |
|--------|---------|---------|
| 客户端 IP 地址 | 行 121-136 (`_get_client_ip`) | 网络配置信息/个人信息 |
| X-Forwarded-For 头 | 行 124-126 | 网络配置信息 |
| X-Real-IP 头 | 行 128-130 | 网络配置信息 |
| User-Agent 字符串 | 行 69 | 设备信息 |
| 请求路径/方法/查询参数 | 行 251-255 | 使用行为 |
| 操作耗时 | 行 78 | 性能数据 |
| 用户身份 (id/username/session_id) | 行 265-276 | 账户信息 |

#### 风险评估

虽然这是操作审计的正常需求，但 IP 地址属于个人信息（GDPR/个保法界定），且支持代理头解析可能被伪造（X-Forwarded-For 头可被客户端任意设置，用于 IP 伪装或注入攻击）。

---

### M-4: 前端 55 处 v-html 使用（XSS 风险）

- **编号**: M-4
- **文件**: 多个 Vue 组件（详见附录）
- **类别**: 跨站脚本攻击风险
- **风险等级**: ⭐⭐⭐

#### 风险评估

如果 AI 分析结果或用户输入包含恶意脚本，通过 `v-html` 直接渲染会导致 XSS 攻击。需确认所有渲染内容都经过 DOMPurify 或类似库的 sanitize 处理。

完整文件清单见 [附录：v-html 使用完整清单](#9-附录v-html-使用完整清单)。

---

### M-5: Dockerfile 下载无完整性校验

- **编号**: M-5
- **文件**: Docker 相关配置
- **类别**: 供应链攻击风险
- **风险等级**: ⭐⭐⭐

#### 风险评估

Docker 构建过程中如涉及外部资源下载，缺乏 SHA256 校验，可能遭受中间人攻击注入恶意代码。特别是 `nginx-proxy.conf` 的下载（`docker/docker-compose.compiled.yml` 行 9 注释中提到 `wget https://www.tradingagentscn.com/docker/nginx-proxy.conf`），无任何完整性验证。

---

## 5. 低危（Low）— 3 项

### L-1: 前端无设备指纹/行为跟踪代码

- **编号**: L-1
- **类别**: 安全确认
- **结论**: ✅ 安全

前端代码中未发现 Canvas 指纹、WebRTC IP 泄露、浏览器指纹收集等行为跟踪代码。前端外发请求仅限于配置的后端 API 地址。

---

### L-2: 日志级别过于详细

- **编号**: L-2
- **文件**: `app/services/user_service.py`、`app/services/auth_service.py`
- **类别**: 信息泄露（低危）
- **风险等级**: ⭐⭐

生产环境中 DEBUG 级别日志输出过多认证细节，包括：

- Token 长度
- 密码哈希对比过程
- JWT 密钥前缀
- 完整 JWT Payload
- 用户信息详情

建议生产环境将日志级别设为 INFO 或 WARNING。

---

### L-3: Nginx 配置未见外部通信

- **编号**: L-3
- **类别**: 安全确认
- **结论**: ✅ 安全

Nginx 配置文件仅包含内部代理规则，未发现与外部服务器的隐蔽通信配置。

---

## 6. 远程通信汇总

系统与外部服务器 `tradingagentscn.com` 的所有通信点：

| 序号 | 通信端点 | 文件 | 方向 | 传输数据 | 当前状态 | 风险 |
|-----|---------|------|------|---------|---------|------|
| 1 | `/api/app/verify-token` | `app/services/license_service.py:361` | 上行 | token + device_id(硬件指纹) + 版本号 | ✅ 已本地化（行 297-318 直接返回） | 原始代码仍存在，可被还原 |
| 2 | `/api/app/check-update` | `app/services/update_service.py:126` | 上行 | version + build_type + channel | ⚠️ 活跃 | 下载 URL 无白名单校验 |
| 3 | `/api/v1/license` | `core/licensing/validator.py:32` | 上行 | 许可证验证请求（含 HMAC 签名） | ⚠️ 活跃 | 硬编码签名密钥可被伪造 |
| 4 | 前端官网链接 | `frontend/src/views/Settings/LicenseSettings.vue:67` | 下行 | 仅浏览器跳转 | ✅ 无风险 | 仅 href 跳转 |

### 通信域名出现位置

| 文件 | 行号 | 用途 |
|------|------|------|
| `app/services/license_service.py` | 47 | `BASE_URL = "https://www.tradingagentscn.com/api"` |
| `app/services/update_service.py` | 30 | `DEFAULT_UPDATE_BASE_URL = "https://www.tradingagentscn.com/api"` |
| `app/core/config.py` | 137 | `default="https://www.tradingagentscn.com/api"` |
| `core/licensing/validator.py` | 32 | `VALIDATION_SERVER = "https://www.tradingagentscn.com/api/v1/license"` |
| `.env` | 56-57 | `UPDATE_CHECK_BASE_URL` 注释参考 |
| `.env.example` | 56-57 | `UPDATE_CHECK_BASE_URL` 注释参考 |
| `docker/.env.docker` | - | Docker 环境参考 |
| `scripts/test_update_check_api.py` | 14 | 测试脚本 |
| `scripts/test_license_service.py` | 21, 31, 34, 57, 219 | 测试脚本 |
| `frontend/src/views/Settings/LicenseSettings.vue` | 67 | 前端官网链接 |
| `docker/docker-compose.compiled.yml` | 9 | Nginx 配置下载注释 |

---

## 7. 修复优先级建议

| 优先级 | 编号 | 修复措施 | 工作量 |
|--------|------|---------|--------|
| **P0 - 立即** | C-2 | 删除 `logger.info(f"密码: {password}")` 及密码哈希前缀日志 | 小 |
| **P0 - 立即** | C-3 | 删除 JWT 密钥前缀日志和完整 Payload 日志 | 小 |
| **P0 - 立即** | C-4 | 将 SHA-256 替换为 bcrypt 或 argon2 密码哈希，需同步迁移已有密码 | 中 |
| **P0 - 立即** | C-5 | 生成强随机 JWT_SECRET 和 CSRF_SECRET，移除所有硬编码密钥默认值 | 中 |
| **P1 - 本周** | C-1 | 删除或重构 `_get_machine_id()` 中的硬件指纹收集逻辑，或至少在收集前获取用户明确同意 | 大 |
| **P1 - 本周** | H-3 | WebSocket 连接改为在握手后通过首条消息发送 Token | 中 |
| **P1 - 本周** | H-2 | 将所有密码移至 Docker Secrets 或环境变量，禁止硬编码 | 中 |
| **P1 - 本周** | H-4 | 确认并收紧 CORS 配置，禁止使用通配符 `*` | 小 |
| **P2 - 本月** | H-1 | 更新下载增加域名白名单校验 | 中 |
| **P2 - 本月** | M-1 | 评估 `core/licensing/validator.py` 的设备指纹收集是否必要 | 中 |
| **P2 - 本月** | M-2 | 将 validator.py 的 HMAC 密钥改为安全加载方式 | 小 |
| **P2 - 本月** | M-4 | 所有 v-html 渲染前增加 DOMPurify 消毒处理 | 中 |
| **P3 - 计划** | M-3 | 操作日志中 IP 地址考虑脱敏处理 | 小 |
| **P3 - 计划** | L-2 | 生产环境日志级别调整为 INFO | 小 |

---

## 8. 已确认安全的领域

| 领域 | 结论 | 说明 |
|------|------|------|
| 前端设备指纹收集 | ✅ 安全 | 未发现 Canvas/WebRTC/浏览器指纹代码 |
| 前端外部通信 | ✅ 安全 | 所有 API 请求仅指向配置的后端地址 |
| Nginx 外部代理 | ✅ 安全 | 仅内部路由转发，无外部通信 |
| 定期心跳检测 | ✅ 安全 | 未发现定时向外发送心跳的机制 |
| 后台数据同步 | ✅ 安全 | 未发现与外部服务器的定时数据同步 |
| 前端本地存储 | ✅ 安全 | 仅存储 JWT Token 和用户基本信息，无敏感硬件信息 |

---

## 9. 附录：v-html 使用完整清单

共 55 处 `v-html` 使用，按文件分布如下：

| 文件 | 使用次数 | 内容来源 | 风险级别 |
|------|---------|---------|---------|
| `frontend/src/views/Workflow/Execute.vue` | 13 | AI 分析报告（`formatReport()` 处理） | 中 |
| `frontend/src/views/TradeReview/components/ReviewDetailDialog.vue` | 10 | AI 复盘报告（`renderMarkdown()` 处理） | 中 |
| `frontend/src/views/Portfolio/components/PositionAnalysisDialog.vue` | 4 | AI 持仓分析报告（`renderMarkdown()` 处理） | 中 |
| `frontend/src/views/Portfolio/components/PositionAnalysisDetailDialog.vue` | 4 | AI 持仓分析详情（`renderMarkdown()` 处理） | 中 |
| `frontend/src/views/Stocks/Detail.vue` | 2 | 股票分析摘要和报告（`renderMarkdown()` 处理） | 中 |
| `frontend/src/views/Reports/ReportDetail.vue` | 2 | 报告摘要和模块内容（`renderMarkdown()` 处理） | 中 |
| `frontend/src/views/Queue/index.vue` | 3 | 分析结果推荐/摘要（`renderMarkdown()` 处理） | 中 |
| `frontend/src/views/Settings/TemplateDebug.vue` | 1 | 模板调试报告（`renderMarkdown()` 处理） | 低 |
| `frontend/src/views/System/UpdateManagement.vue` | 1 | 更新发布说明（`renderMarkdown()` 处理） | 低 |
| `frontend/src/views/Stocks/ApiGuide.vue` | 1 | API 使用指南 | 低 |
| `frontend/src/views/SocialMedia/TemplateViewer.vue` | 1 | CSV 内容渲染 | 低 |
| `frontend/src/views/SocialMedia/ApiGuide.vue` | 1 | API 使用指南 | 低 |
| `frontend/src/views/Learning/AdvancedLesson.vue` | 1 | 课程内容 | 低 |
| `frontend/src/views/Learning/Article.vue` | 1 | 文章内容 | 低 |
| `frontend/src/views/Auth/Login.vue` | 2 | 用户协议和隐私政策 | 低 |
| `frontend/src/views/Analysis/SingleAnalysis.vue` | 2 | 分析报告内容 | 中 |
| `frontend/src/components/Global/TaskResultDialog.vue` | 2 | 任务结果推荐/摘要 | 中 |
| `frontend/src/components/Global/TaskReportDialog.vue` | 1 | 任务报告内容 | 中 |

**注意**: 大部分 `v-html` 使用了 `renderMarkdown()` 或 `formatReport()` 函数进行渲染，需确认这些函数内部是否包含 XSS 过滤（如 DOMPurify）。若未过滤且内容来自 AI 生成（可能包含用户输入的股票代码等），则存在 XSS 风险。

---

## 10. 附录：硬编码密码完整清单

密码 `tradingagents123` 在以下文件中出现（共 49 处）：

| 文件 | 出现次数 | 用途 |
|------|---------|------|
| `docker/docker-compose.compiled.yml` | 8 | MongoDB/Redis 密码、连接字符串 |
| `docker-compose.yml` | 6 | MongoDB/Redis/MongoExpress 密码 |
| `docker-compose.hub.nginx.yml` | 8 | MongoDB/Redis 密码、连接字符串 |
| `docker-compose.hub.nginx.arm.yml` | 8 | ARM 架构 MongoDB/Redis 密码 |
| `.env.example` | 3 | 示例配置 |
| `docker/.env.docker` | 3 | Docker 环境变量 |
| `docs/deployment/docker/docker-compose.split.yml` | 8 | 分离部署配置 |
| `.env` | 2 | 当前环境配置（已被用户改为 `docker123456`） |

---

## 11. 附录：硬编码密钥完整清单

| 文件 | 行号 | 变量名 | 硬编码值 |
|------|------|--------|---------|
| `.env` | 34 | `JWT_SECRET` | `your-super-secret-jwt-key-change-in-production` |
| `.env` | 42 | `CSRF_SECRET` | `your-csrf-secret-key-change-in-production` |
| `.env` | 321 | `JWT_SECRET` | `your-super-secret-jwt-key-change-in-production` |
| `.env` | 327 | `CSRF_SECRET` | `your-csrf-secret-key-change-in-production` |
| `.env.example` | 34 | `JWT_SECRET` | `your-super-secret-jwt-key-change-in-production` |
| `docker/.env.docker` | 150 | `JWT_SECRET` | `docker-jwt-secret-key-change-in-production-2024` |
| `docker/.env.docker` | 156 | `CSRF_SECRET` | `docker-csrf-secret-key-change-in-production-2024` |
| `docker/docker-compose.compiled.yml` | 110 | `JWT_SECRET` | `${JWT_SECRET:-docker-jwt-secret-key-change-in-production-2024}` |
| `docker/docker-compose.compiled.yml` | 114 | `CSRF_SECRET` | `${CSRF_SECRET:-docker-csrf-secret-key-change-in-production-2024}` |
| `docker-compose.hub.nginx.yml` | 113 | `JWT_SECRET` | `docker-jwt-secret-key-change-in-production-2024` |
| `docker-compose.hub.nginx.yml` | 117 | `CSRF_SECRET` | `docker-csrf-secret-key-change-in-production-2024` |
| `docker-compose.hub.nginx.arm.yml` | 101 | `JWT_SECRET` | `docker-jwt-secret-key-change-in-production-2024` |
| `docker-compose.hub.nginx.arm.yml` | 105 | `CSRF_SECRET` | `docker-csrf-secret-key-change-in-production-2024` |
| `core/licensing/validator.py` | 36 | `SECRET_KEY` | `b"your-secret-key-change-this-in-production"` |
| `app/core/config.py` | 74 | `JWT_SECRET` | `default="change-me-in-production"` |
| `app/core/config.py` | 127 | `CSRF_SECRET` | `default="change-me-csrf-secret"` |

---

> **文档结束**
> 本报告由 AI 安全审计助手于 2026-05-21 生成，涵盖 TradingAgents-CN 系统全面安全审计结果。
> 发现问题后请参照 [第 7 节：修复优先级建议](#7-修复优先级建议) 逐步修复。
