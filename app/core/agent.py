from asyncio import Lock
from pathlib import Path

from app.config import CFG
from app.core.mcp import mcp_client
from app.core.tools import db_query, return_file
from deepagents import create_deep_agent
from deepagents.backends import CompositeBackend, FilesystemBackend, LocalShellBackend
from langchain.chat_models import init_chat_model
from langgraph.graph.state import CompiledStateGraph

# 路径常量
CURRENT_DIR = Path(__file__).parent  # core
UP1_DIR = CURRENT_DIR.parent  # app
UP2_DIR = UP1_DIR.parent  # 项目根目录

DEEPAGENTS_ROOT = UP2_DIR / ".deepagents"
SKILLS_DIR = DEEPAGENTS_ROOT / "skills"
WORKSPACES_DIR = DEEPAGENTS_ROOT / "workspaces"

# 全局 Agent 实例（按会话工作区缓存）
_agents: dict[str, CompiledStateGraph] = {}
_MAX_CACHED_AGENTS = 64
_agent_lock = Lock()

def get_workspace_dir(user_id: int, conversation_id: int) -> Path:
    """获取并确保用户会话工作区目录存在"""
    workspace_dir = WORKSPACES_DIR / f"user_{user_id}" / str(conversation_id)
    workspace_dir.mkdir(parents=True, exist_ok=True)
    return workspace_dir

def _build_backend(workspace_dir: Path) -> CompositeBackend:
    """按工作区目录构建后端实例

    deepagents 0.7 起不再接受 backend 工厂函数，必须传入已初始化的实例，
    因此改为按会话工作区构建（Agent 也按工作区缓存）。
    """
    # 工作区文件系统后端
    workspace_backend = LocalShellBackend(
        root_dir=Path(workspace_dir), virtual_mode=True, inherit_env=True
    )

    # 技能文件系统后端
    SKILLS_DIR.mkdir(parents=True, exist_ok=True)
    skills_backend = FilesystemBackend(root_dir=SKILLS_DIR, virtual_mode=True)

    return CompositeBackend(
        default=workspace_backend, routes={"/skills/": skills_backend}
    )


async def _build_agent(workspace_dir: Path) -> CompiledStateGraph:
    """创建 Agent 实例"""
    # 模型
    model_cfg = CFG.lm_config.models[CFG.lm_config.active]
    model = init_chat_model(
        model_provider="openai",
        model=model_cfg.model,
        base_url=model_cfg.base_url,
        api_key=model_cfg.api_key,
        profile=model_cfg.profile,
        **model_cfg.params,
    )

    # MCP 工具
    mcp_tools = await mcp_client.get_tools()

    # 所有工具
    tools = [db_query, return_file, *mcp_tools]

    # 创建 Agent
    agent = create_deep_agent(
        model=model,
        tools=tools,
        backend=_build_backend(workspace_dir),
        skills=["/skills/"],
    )

    return agent

async def get_agent(workspace_dir: Path) -> CompiledStateGraph:
    """获取指定工作区对应的 Agent 实例，不存在时按需创建并缓存"""
    key = str(Path(workspace_dir))
    cached = _agents.get(key)
    if cached is not None:
        return cached

    async with _agent_lock:
        cached = _agents.get(key)
        if cached is None:
            cached = await _build_agent(Path(workspace_dir))
            # 简单上限控制，避免会话长期累积导致内存膨胀
            if len(_agents) >= _MAX_CACHED_AGENTS:
                _agents.pop(next(iter(_agents)))
            _agents[key] = cached
        return cached
