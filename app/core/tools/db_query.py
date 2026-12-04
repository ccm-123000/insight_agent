import csv
import json
import re
from collections.abc import AsyncIterator
from datetime import datetime
from pathlib import Path
from typing import Annotated, Any

from app.config import CFG
from app.utils.http_client import get_http_client
from langchain.tools import tool
from langgraph.prebuilt.tool_node import ToolRuntime

DB_QUERY_URL = CFG.data_agent.base_url + CFG.data_agent.query
PREVIEW_ROWS = 5


def _safe_file_stem(name: str) -> str:
    """把模型给出的文件名清洗成安全的纯文件名

    模型可能返回 '../x'、'C:/tmp/x' 或含 Windows 非法字符的名字，
    这里只保留最后一段并替换非法字符，保证产物只会落在工作区内。
    """
    stem = Path(name.replace("\\", "/")).name
    stem = re.sub(r'[<>:"|?*\x00-\x1f]', "_", stem).strip(". ")
    return (stem or "数据库查询结果")[:100]

async def _stream_db_query(query: str) -> AsyncIterator[dict[str, Any]]:
    """流式调用 data-agent 查询接口并产出 SSE 消息"""
    client = get_http_client()
    async with client.stream(
        "POST",
        DB_QUERY_URL,
        json={"query": query},
        headers={"accept": "text/event-stream"},
    ) as resp:
        resp.raise_for_status()

        async for line in resp.aiter_lines():
            if not line or not line.startswith("data:"):
                continue

            payload = line.removeprefix("data:").strip()
            if not payload:
                continue

            try:
                yield _normalize_chunk(json.loads(payload))
            except json.JSONDecodeError as exc:
                yield {
                    "type": "error",
                    "message": f"SSE payload JSON decode failed: {exc}",
                    "raw_payload": payload,
                }


def _normalize_chunk(chunk: Any) -> dict[str, Any]:
    """将 data-agent 的 SSE 事件统一为 {type, ...} 结构

    data-agent 直接输出 ``{"stage": ...}`` / ``{"result": ...}`` / ``{"error": ...}``，
    这里统一为 ``{"type": "stage"|"result"|"error", ...}``，便于上层消费。
    """
    if not isinstance(chunk, dict):
        return {"type": "result", "data": chunk}

    if "type" in chunk:
        return chunk

    if "result" in chunk:
        return {"type": "result", "data": chunk["result"]}

    if "error" in chunk:
        return {"type": "error", "message": chunk["error"]}

    if "stage" in chunk:
        return {"type": "stage", "message": chunk["stage"]}

    return {"type": "result", "data": chunk}

def _normalize_rows(result: Any) -> list[dict[str, Any]] | None:
    """将查询结果规范化为表格行列表，非表格结果返回 None"""
    if not isinstance(result, list):
        return None
    if not result:
        return []
    if not all(isinstance(row, dict) for row in result):
        return None
    return result

def _write_csv_result(file_path: Path, rows: list[dict[str, Any]]) -> list[str]:
    """将表格结果写入 CSV 文件并返回字段列表"""
    fieldnames: list[str] = []
    for row in rows:
        for key in row:
            if key not in fieldnames:
                fieldnames.append(key)

    with file_path.open("w", encoding="utf-8", newline="") as fp:
        writer = csv.DictWriter(fp, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)

    return fieldnames

def _write_json_result(file_path: Path, result: Any) -> None:
    """将非表格结果写入 JSON 文件"""
    with file_path.open("w", encoding="utf-8") as fp:
        json.dump(result, fp, ensure_ascii=False, indent=2, default=str)

@tool
async def db_query(
    runtime: ToolRuntime,
    query: Annotated[
        str, "用户的自然语言数据查询需求，例如查看销量、库存、退货率等业务问题"
    ],
    file_name: Annotated[str, "输出查询结果文件的文件名"],
) -> dict[str, Any]:
    """查询数据库业务数据，将最终结果写入当前会话工作区，并返回文件路径、字段和前几行数据"""
    # 获取工作区目录
    workspace_dir = runtime.config.get("configurable", {}).get("workspace_dir")
    if workspace_dir is None:
        return {"status": "error", "message": "workspace_dir not found in config"}
    workspace_dir = Path(workspace_dir)

    result: Any = None

    try:
        async for chunk in _stream_db_query(query):
            chunk_type = chunk.get("type")

            if chunk_type == "result":
                result = chunk.get("data")
                continue

            if chunk_type == "error":
                return {
                    "status": "error",
                    "message": chunk.get("message", "unknown error"),
                }
    except Exception as exc:
        return {
            "status": "error",
            "message": f"db_query failed: {type(exc).__name__}: {exc!r}",
        }
    if result is None:
        return {
            "status": "error",
            "message": "data query API finished without result",
        }

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    tabular_rows = _normalize_rows(result)
    file_name = _safe_file_stem(file_name or f"数据库查询结果_{timestamp}")

    try:
        # 与 README / Skill 约定一致：原始查询结果统一落在 workspace/db_query_results/
        result_dir = workspace_dir / "db_query_results"
        result_dir.mkdir(parents=True, exist_ok=True)
        if tabular_rows is not None:
            file_path = result_dir / f"{file_name}.csv"
            fields = _write_csv_result(file_path, tabular_rows)
            preview_rows = tabular_rows[:PREVIEW_ROWS]
            pandas_read_hint = f"pd.read_csv('{file_path.as_posix()}')"
        else:
            file_path = result_dir / f"{file_name}.json"
            _write_json_result(file_path, result)
            fields = []
            preview_rows = (
                result[:PREVIEW_ROWS] if isinstance(result, list) else [result]
            )
            pandas_read_hint = f"pd.read_json('{file_path.as_posix()}')"
        # 兜底校验：清洗后的路径必须仍在工作区内
        if workspace_dir.resolve() not in file_path.resolve().parents:
            return {
                "status": "error",
                "message": "file path escapes workspace",
            }
    except Exception as exc:
        return {
            "status": "error",
            "message": (
                f"failed to write query result file: {type(exc).__name__}: {exc!r}"
            ),
        }

    return {
        "status": "success",
        "file_path": file_path.as_posix(),
        "file_format": file_path.suffix.lstrip("."),
        "pandas_read_hint": pandas_read_hint,
        "fields": fields,
        "preview_rows": preview_rows,
        "row_count": len(tabular_rows) if tabular_rows is not None else None,
    }
