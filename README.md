# Insight Agent · 归因分析智能体

面向归因分析场景的智能体应用：围绕一个真实分析任务持续推进，先通过 `data_agent` 查数，再在工作区用 pandas 做多维拆解，最后产出 HTML 分析报告。

## 功能概览

- **会话管理**：创建 / 查询 / 重命名 / 逻辑删除会话，支持草稿会话承接先上传的附件
- **流式聊天**：基于 WebSocket 把模型消息、工具调用、工具结果实时推送到前端
- **Agent 运行时**：基于 deepagents 组织模型、内建工具、MCP 工具与 Skill
- **工作区机制**：每个用户会话一个独立工作区，承接附件、中间产物与最终报告
- **数据查询**：通过 `db_query` 调用外部 Data Agent（`data_agent` 工具模块）查询业务数据
- **文件返回**：通过 `return_file` 把工作区文件作为附件返回前端
- **上下文压缩**：识别 `_summarization_event`，持久化摘要并在重连时恢复
- **用户鉴权**：HTTP 令牌校验 + WebSocket 临时 Token + 用户级数据隔离

## 技术栈

| 层 | 技术 |
| --- | --- |
| 后端 | Python 3.12+、FastAPI、SQLAlchemy(async)、Redis、DeepAgents、LangChain |
| 前端 | React、Vite、TypeScript、Zustand、shadcn/ui、Tailwind CSS |
| 存储 | MySQL（会话/消息/上下文压缩）、Redis（WebSocket 临时令牌） |
| 外部依赖 | 认证服务、Data Agent、MCP 服务 |

## 目录结构

```
insight-agent/
├── app/
│   ├── main.py              # 应用入口
│   ├── config.py            # 配置加载
│   ├── init_db.py           # 建库、执行 SQL、生成 ORM 实体
│   ├── core/                # Agent、MCP、工具
│   ├── routers/             # HTTP / WebSocket / 前端托管
│   ├── services/            # 聊天服务
│   ├── schemas/             # 前后端协议
│   ├── mappers/             # 三种消息格式转换
│   ├── entities/            # 数据库实体
│   ├── repositories/        # 数据访问
│   ├── middlewares/         # 鉴权、链路日志
│   ├── exceptions/          # 业务异常与统一处理
│   ├── utils/               # 数据库、Redis、HTTP、日志、上下文
│   └── static/dist/         # 前端构建产物（已随仓库提交）
├── fd/                      # 前端源码（React + Vite + TS）
├── data_agent/              # Data Agent（db_query 工具后端，NL2SQL + LangGraph）
├── configs/                 # config.yml 与 .env
├── sql/mysql/chat.sql       # 建表脚本
└── .deepagents/skills/      # insight 归因分析 Skill
```

## 快速开始

### 1. 准备基础服务

- MySQL 8（默认 `127.0.0.1:3306`）
- Redis（默认 `127.0.0.1:6379`）
- 认证服务（提供 `/api/introspection` 令牌校验）
- Data Agent（提供 `/api/query` SSE 查询接口，源码在本仓库 `data_agent/` 目录）

### 2. 安装依赖

```bash
uv sync
```

### 3. 配置

```bash
cp configs/.env.example configs/.env
```

按需修改 `configs/.env`：

```ini
APP_DB_PASSWORD=123321
REDIS_PASSWORD=
TAVILY_API_KEY=
OPENROUTER_API_KEY=
```

同时按实际环境调整 `configs/config.yml` 中的数据库、Redis、模型、MCP、认证服务与 Data Agent 地址。

### 4. 初始化数据库

```bash
uv run python -m app.init_db
```

该命令会删除并重建 `chat` 库、执行 `sql/mysql/chat.sql`，并用 sqlacodegen 在 `app/entities/` 下生成 ORM 实体（生成结果与仓库内实体保持一致）。

### 5. 启动服务

```bash
uv run uvicorn app.main:app --host 0.0.0.0 --port 7300 --reload
```

或：

```bash
uv run python -m app.main
```

访问：

- 前端页面：<http://127.0.0.1:7300/>
- 健康检查：<http://127.0.0.1:7300/health>
- 接口文档：<http://127.0.0.1:7300/docs>

### 6. 前端开发与构建

前端源码位于 `fd/`：

```bash
cd fd
npm install
npm run dev      # 开发模式，自动代理 /api 到 127.0.0.1:7300
npm run build    # 构建到 ../app/static/dist
```

仓库已提交构建产物，直接启动后端即可访问页面；修改前端后重新执行 `npm run build` 即可。

## 接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | 健康检查 |
| GET | `/api/chat/ls` | 会话列表 |
| POST | `/api/chat/create` | 创建会话（支持 `is_draft`） |
| POST | `/api/chat/update` | 修改会话标题 |
| POST | `/api/chat/delete` | 逻辑删除会话 |
| GET | `/api/chat/ls/{conversation_id}` | 历史消息 |
| POST | `/api/chat/attachment/upload` | 上传附件到会话工作区 |
| POST | `/api/chat/attachment/delete` | 删除工作区附件 |
| GET | `/api/chat/attachment/get` | 下载工作区附件 |
| POST | `/api/chat/ws-token` | 申请 WebSocket 临时令牌（30 秒、一次性） |
| WS | `/api/chat/ws/chat` | 流式聊天 |
| ANY | `/auth-api/{path}` | 认证服务反向代理 |

所有 `/api/**` 请求需要携带 `Authorization: Bearer <access_token>`。

## Agent 工作区

工作区位于 `.deepagents/workspaces/user_{user_id}/{conversation_id}`，Skill 位于 `.deepagents/skills/`（通过 `/skills/` 挂载给 Agent）。分析产物约定：

- `db_query_results/`：原始查询结果
- `analysis/`：清洗、汇总、归因拆解、图表数据
- `outputs/`：HTML 报告等交付文件

## 与 data_agent 的关系

`db_query` 工具通过 `configs/config.yml` 中的 `data_agent.base_url` 调用独立部署的 Data Agent：

```yaml
data_agent:
  base_url: http://127.0.0.1:8000
  query: /api/query
```

Data Agent 源码随本仓库一并提供，位于 `data_agent/`（为便于直接部署而同步的副本，
开发主目录仍为 `D:/python project/pyGit/data_agent/data-agent`）。启动方式：

```bash
cd data_agent
uv sync
cd docker && docker compose up -d      # MySQL / ES / Qdrant / Embedding
cd ..
uv run python -m app.scripts.build_meta_knowledge   # 首次构建元数据知识库
uv run fastapi dev main.py                          # 默认 127.0.0.1:8000
```

`data_agent` 的 SSE 输出格式为 `{"stage": ...}` / `{"result": [...]}` / `{"error": ...}`，
`db_query` 内部会统一转换为 `{"type": "stage"|"result"|"error", ...}` 后再消费。
