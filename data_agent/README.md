# 掌柜问数 · data-agent

基于 **LangGraph** 的指标/维度问数智能体（NL2SQL）：把用户的自然语言问题转换成 SQL，
在数据仓库（dw 库）中执行并返回结构化结果。它同时作为 **insight_agent** 的 `db_query` 工具后端使用。

## 一、整体流程

```
用户问题
  → extract_keyword        jieba TF-IDF 提取关键字
  → recall_column          Qdrant 字段向量召回
  → recall_metric          Qdrant 指标向量召回
  → recall_value           Elasticsearch 字段取值全文召回
  → merge_recall           合并三路召回，按表聚合字段，补齐主外键
  → filter_table           大模型过滤与问题相关的表/字段
  → filter_metric          大模型过滤与问题相关的指标
  → add_context            补充当前时间、数据库版本/方言
  → generate_sql           大模型生成 SQL
  → validate_sql           explain 校验 SQL
      ├─ 校验通过 → execute_sql
      └─ 校验失败 → correct_sql → execute_sql
  → execute_sql            执行 SQL，输出统计结果
```

每个节点通过 `runtime.stream_writer` 推送进度或结果：

- 进度：`{"stage": "..."}`
- 结果：`{"result": [...]}`（仅在 `execute_sql` 节点）
- 异常：`{"error": "..."}`

## 二、目录结构

```
data-agent/
├── app/
│   ├── agent/
│   │   ├── context.py          # 运行时上下文（各 repository / embedding 客户端）
│   │   ├── graph.py            # LangGraph 工作流定义
│   │   ├── llm.py              # 大模型初始化
│   │   ├── state.py            # 图状态定义
│   │   └── nodes/              # 各节点实现
│   ├── api/
│   │   ├── dependencies.py     # 依赖注入
│   │   ├── routers/            # 路由（/api/query）
│   │   └── schemas/            # 请求/响应模型
│   ├── clients/                # MySQL / Qdrant / ES / Embedding 客户端管理器
│   ├── conf/                   # 配置解析（app_config.py / meta_config.py）
│   ├── core/                   # 日志、请求上下文、lifespan
│   ├── models/                 # ORM、Qdrant、ES 数据模型
│   ├── repositories/           # 各存储的读写层
│   ├── scripts/
│   │   └── build_meta_knowledge.py  # 构建元数据知识库入口脚本
│   └── services/
│       ├── meta_knowledge_service.py # 元数据知识库构建业务
│       └── query_service.py          # 问数业务（SSE 流式输出）
├── conf/
│   ├── app_config.yaml         # 应用配置（数据库、Qdrant、ES、Embedding、LLM）
│   └── meta_config.yaml        # 待同步的表与指标配置
├── docker/                     # 基础设施（MySQL / ES / Kibana / Qdrant / Embedding）
├── prompts/                    # 各节点提示词
├── prompt/prompt_loader.py     # 提示词加载器
├── main.py                     # FastAPI 入口
└── pyproject.toml
```

## 三、快速开始

### 1. 准备环境

需要 Python 3.12+，以及 [uv](https://docs.astral.sh/uv/)。

```bash
cd data_agent        # 本目录（在 insight_agent 仓库中原路径为 data_agent/）
uv sync
```

### 2. 启动基础设施

```bash
cd docker
docker compose up -d
```

启动内容：MySQL(3306)、Elasticsearch(9200)、Kibana(5601)、Qdrant(6333)、
Embedding 服务(8081, text-embeddings-inference + bge-large-zh-v1.5)。

> `docker/embedding/bge-large-zh-v1.5` 需放置 bge-large-zh-v1.5 模型文件。
> Elasticsearch 自带 IK 分词插件（`docker/elasticsearch/plugins`）。
> MySQL 首次启动会自动执行 `docker/mysql/dw.sql`、`docker/mysql/meta.sql` 初始化库表。

### 3. 修改配置

- `conf/app_config.yaml`：数据库连接、Qdrant/ES/Embedding 地址、LLM 配置。
  `llm.api_key` 需替换为自己的 DeepSeek API Key。
- `conf/meta_config.yaml`：声明需要同步进元数据知识库的表、字段、指标。

### 4. 构建元数据知识库（首次必须执行）

```bash
uv run python -m app.scripts.build_meta_knowledge
```

该步骤会：把表/字段/指标写入 meta 库 → 为字段和指标建立 Qdrant 向量索引 → 为需要同步的字段取值建立 ES 全文索引。

### 5. 启动服务

```bash
fastapi dev main.py
# 或
uv run fastapi dev main.py
```

默认监听 `http://127.0.0.1:8000`。

## 四、接口

### POST /api/query

请求：

```json
{ "query": "华北地区2025年1月的销售总额是多少" }
```

响应：`text/event-stream`，逐条推送

```
data: {"stage": "提取关键字"}

data: {"stage": "召回字段信息"}

...

data: {"result": [{"销售总额": 41099.5}]}
```

出错时推送 `data: {"error": "..."}`。

## 五、作为 insight_agent 的工具

`insight_agent` 通过 `app/core/tools/db_query.py` 调用本服务的 `/api/query`，
把最终 `result` 落成 CSV/JSON 文件供后续归因分析。因此本服务需先启动，
并在 `insight_agent/configs/config.yml` 的 `data_agent.base_url` 中指向本服务地址。
