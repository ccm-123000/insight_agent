import asyncio
from contextvars import ContextVar

"""
创建上下文变量对象， 用于在异步/多请求场景下存储和获取当前请求的唯一标识request_id
参数1：上下文变量的名称，用于标识变量的用途
参数2：指定默认值，当未显式设置reqeust_id时，获取到的值为1
"""
_req_id_context_var: ContextVar[int] = ContextVar("request_id", default=1)

def set_request_id(request_id: int):
    """
    保存request_id
    """
    _req_id_context_var.set(request_id)

def get_request_id() -> int:
    """
    读取保存的request_id
    """
    return _req_id_context_var.get()