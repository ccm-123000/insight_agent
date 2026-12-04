"""回归测试：覆盖已修复的 insight_agent 缺陷，不需要 MySQL/Redis/LLM。

运行：python tests/test_regressions.py
"""
import asyncio
import inspect
import os
import sys
import traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

# 配置读取依赖这些环境变量，测试时给出占位值
for _k, _v in {
    "TAVILY_API_KEY": "test",
    "MYSQL_HOST": "127.0.0.1",
    "MYSQL_PORT": "3306",
    "MYSQL_USER": "root",
    "MYSQL_PASSWORD": "test",
    "REDIS_HOST": "127.0.0.1",
    "REDIS_PORT": "6379",
    "MODEL_API_KEY": "test",
    "OPENAI_API_KEY": "sk-test",
}.items():
    os.environ.setdefault(_k, _v)

PASSED, FAILED = [], []


def check(name):
    def deco(fn):
        try:
            fn()
            PASSED.append(name)
            print(f"  PASS  {name}")
        except Exception as exc:
            FAILED.append((name, exc))
            print(f"  FAIL  {name}: {exc}")
            traceback.print_exc()
        return fn

    return deco


# ---------------------------------------------------------------- 越权读取
@check("历史消息接口：校验会话归属（IDOR）")
def _():
    from app.routers.api import chat as chat_router

    fn = chat_router.api_get_messages
    params = inspect.signature(fn).parameters
    assert "request" in params, "缺少 Request 参数，无法取到用户身份"

    src = inspect.getsource(fn)
    assert "conversation_repo.get_by_id" in src
    assert "conversation.user_id != user_id" in src
    assert "ConversationNotFound" in src


# ---------------------------------------------------------------- 路由顺序
@check("路由注册顺序：/auth-api 先于 SPA 通配路由")
def _():
    from app.routers.frontend import router

    paths = [getattr(r, "path", "") for r in router.routes]
    api_idx = paths.index("/auth-api/{path:path}")
    spa_idx = paths.index("/{full_path:path}")
    assert api_idx < spa_idx, f"顺序错误：auth-api={api_idx}, spa={spa_idx}"


@check("路由顺序：GET /auth-api/** 命中代理而不是 404")
def _():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.routers.frontend import router

    app = FastAPI()
    app.include_router(router)
    resp = TestClient(app).get("/auth-api/anything")
    # 代理被走到（认证服务不可用时应为 502），而不是被 SPA 通配路由拦成 404
    assert resp.status_code != 404, "GET /auth-api/** 仍被 SPA 路由抢占"
    assert resp.status_code in (502, 200, 401, 403), resp.status_code


# ---------------------------------------------------------------- SQL
@check("建表脚本：context_compaction 语句完整")
def _():
    sql = (ROOT / "sql" / "mysql" / "chat.sql").read_text(encoding="utf-8")
    assert sql.strip().endswith(";"), "脚本未以分号结束"
    # 每个 CREATE TABLE 块内部括号必须配平
    assert sql.count("(") == sql.count(")"), "括号不配平"
    idx = sql.index("CREATE TABLE `context_compaction`")
    assert sql[idx:].strip().endswith(";"), "context_compaction 建表语句未闭合"


# ---------------------------------------------------------------- init_db
@check("init_db：反射为空时拒绝覆盖 ORM 实体")
def _():
    from app.init_db import DBInit

    tmp = ROOT / "tests" / "_tmp_entities.py"
    if tmp.exists():
        tmp.unlink()

    dbi = object.__new__(DBInit)
    try:
        asyncio.run(DBInit.gen_tb_model(dbi, tmp, "sqlite://"))
    except RuntimeError as exc:
        assert "反射数据库结构为空" in str(exc)
    else:
        raise AssertionError("空库反射应当抛错")
    finally:
        assert not tmp.exists(), "失败时不应写入/覆盖实体文件"


@check("init_db：DDL 失败不再被吞掉")
def _():
    from app.init_db import MyInit

    for method in ("delete_db", "create_db", "exec_sql_file"):
        src = inspect.getsource(getattr(MyInit, method))
        assert "raise" in src, f"{method} 仍然静默吞错"


@check("init_db：数据库连接串对密码做转义")
def _():
    from app.init_db import MyInit

    class Cfg:
        user = "root"
        password = "p@ss:word/1"
        host = "127.0.0.1"
        port = 3306

    init = object.__new__(MyInit)
    init.config = Cfg()
    url = MyInit.get_sync_db_url(init, "chat")
    assert "p%40ss%3Aword%2F1" in url, url


# ---------------------------------------------------------------- 并发序号
@check("context_seq：每轮从数据库取号，且写入冲突会重试")
def _():
    from app.repositories import message_repo
    from app.routers.api import chat as chat_router
    from app.services import chat_service

    assert hasattr(message_repo, "get_max_context_seq")

    ws_src = inspect.getsource(chat_router)
    assert "get_max_context_seq" in ws_src
    assert "cur_context_seq += 1" not in ws_src, "仍在用连接内局部变量自增"

    svc_src = inspect.getsource(chat_service._add_message)
    assert "IntegrityError" in svc_src and "retry_times" in svc_src


@check("上下文压缩：不再多替换一条消息（off-by-one）")
def _():
    from app.services import chat_service

    src = inspect.getsource(chat_service.stream_chat)
    assert "+ (1 if has_applied_summary else 0)" not in src
    assert "messages[:replace_cutoff_index]" in src


# ---------------------------------------------------------------- 工具安全
@check("db_query：文件名清洗挡住路径穿越")
def _():
    from app.core.tools.db_query import _safe_file_stem

    assert _safe_file_stem("../etc/passwd") == "passwd"
    assert _safe_file_stem("C:/tmp/x") == "x"
    assert _safe_file_stem("..\\..\\x") == "x"
    assert _safe_file_stem("a<b>c:*.csv") == "a_b_c__.csv"
    assert _safe_file_stem("") == "数据库查询结果"
    # 清洗后不应含路径分隔符
    for name in ("../../x", "/etc/passwd", "a/b"):
        assert "/" not in _safe_file_stem(name)


@check("Skill 文档：不包含他人机器的绝对路径")
def _():
    skill = (ROOT / ".deepagents/skills/insight/SKILL.md").read_text(encoding="utf-8")
    assert "/home/" not in skill
    assert "scripts/render_report.py" in skill


# ---------------------------------------------------------------- 前端
@check("前端：工具消息也渲染附件下载入口")
def _():
    src = (ROOT / "fd/src/components/MessageBubble.tsx").read_text(encoding="utf-8")
    assert src.count("<AttachmentList") >= 2, "工具分支没有渲染附件列表"
    tool_branch = src.split("if (isTool)")[1].split("return (")[1].split(");")[0]
    assert "AttachmentList" in tool_branch


# ---------------------------------------------------------------- 鉴权
@check("鉴权：introspection 缺字段返回 502 而不是 500")
def _():
    from app.middlewares import auth

    src = inspect.getsource(auth.authenticate_authorization)
    tail = src.split("if not data.active:")[1]
    assert "try:" in tail and "except ValueError" in tail
    assert "AuthServiceResponseError" in tail


# ---------------------------------------------------------------- 基础设施
@check("Redis：单例懒加载加锁")
def _():
    from app.utils import redis as redis_util

    src = (ROOT / "app/utils/redis.py").read_text(encoding="utf-8")
    assert "asyncio.Lock()" in src and "async with _redis_lock" in src

    async def run():
        a = await redis_util.get()
        b = await redis_util.get()
        assert a is b
        await redis_util.close()

    asyncio.run(run())


@check("MCP：支持 stdio（command/args），未知 transport 明确报错")
def _():
    from types import SimpleNamespace

    from app.core import mcp

    conn = mcp._build_connection(
        "demo",
        SimpleNamespace(transport="stdio", command="npx", args=["-y", "server"],
                        env=None, url=None, headers=None),
    )
    assert conn["command"] == "npx"
    assert conn["args"] == ["-y", "server"]

    try:
        mcp._build_connection(
            "bad",
            SimpleNamespace(transport="unknown", command=None, args=None,
                            env=None, url="x", headers=None),
        )
    except ValueError as exc:
        assert "不支持的 MCP transport" in str(exc)
    else:
        raise AssertionError("未知 transport 应当报错")


@check("Agent：backend 传实例而非工厂（deepagents 0.7 已移除工厂支持）")
def _():
    from app.core import agent as agent_mod
    from deepagents.backends import CompositeBackend

    src = (ROOT / "app/core/agent.py").read_text(encoding="utf-8")
    assert "backend=_build_backend(" in src
    assert "backend=_backend_factory" not in src

    backend = agent_mod._build_backend(ROOT / "tests" / "_tmp_ws")
    assert isinstance(backend, CompositeBackend)

    # 直接验证当前版本的 deepagents 会拒绝工厂
    from deepagents import create_deep_agent

    try:
        create_deep_agent(model="openai:gpt-4o-mini", tools=[], backend=lambda rt: None)
    except TypeError as exc:
        assert "Backend factories were removed" in str(exc)


if __name__ == "__main__":
    print(f"\n通过 {len(PASSED)} 项，失败 {len(FAILED)} 项")
    for name, exc in FAILED:
        print(f"  - {name}: {exc}")
    sys.exit(1 if FAILED else 0)
