from app.config import CFG
from langchain_mcp_adapters.client import MultiServerMCPClient
from langchain_mcp_adapters.sessions import (
    SSEConnection,
    StdioConnection,
    StreamableHttpConnection,
    WebsocketConnection,
)

CONNECTION_MAP = {
    "sse": SSEConnection,
    "stdio": StdioConnection,
    "websocket": WebsocketConnection,
    "streamable_http": StreamableHttpConnection,
}


def _build_connection(name: str, mcp_cfg):
    """按 transport 组装连接参数

    stdio 用 command/args/env，网络型用 url/headers；
    未知 transport 给出明确报错，避免静默 KeyError。
    """
    if mcp_cfg.transport not in CONNECTION_MAP:
        raise ValueError(
            f"不支持的 MCP transport: {mcp_cfg.transport}（服务 {name}），"
            f"可选值: {list(CONNECTION_MAP)}"
        )

    kwargs: dict = {"transport": mcp_cfg.transport}

    if mcp_cfg.transport == "stdio":
        if not mcp_cfg.command:
            raise ValueError(f"MCP 服务 {name} 使用 stdio 时必须配置 command")
        kwargs["command"] = mcp_cfg.command
        kwargs["args"] = mcp_cfg.args or []
        if mcp_cfg.env:
            kwargs["env"] = mcp_cfg.env
    else:
        if not mcp_cfg.url:
            raise ValueError(
                f"MCP 服务 {name} 使用 {mcp_cfg.transport} 时必须配置 url"
            )
        kwargs["url"] = mcp_cfg.url
        if mcp_cfg.headers:
            kwargs["headers"] = mcp_cfg.headers

    return CONNECTION_MAP[mcp_cfg.transport](**kwargs)


# 按配置中的 transport 字段构造每个 MCP 服务的连接实例
connections = {
    name: _build_connection(name, mcp_cfg) for name, mcp_cfg in CFG.mcp.items()
}

# 将多个 MCP 服务连接聚合成一个统一客户端
mcp_client = MultiServerMCPClient(connections)
