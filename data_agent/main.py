import uuid

from fastapi import FastAPI, Request
from app.api.routers.query_router import query_router
from app.core.context import set_request_id
from app.core.lifespan import lifespan

# 声明fastapi对象
app = FastAPI(lifespan=lifespan)
# 绑定查询router
app.include_router(query_router)



# 添加中间件，在每个请求中生成唯一的request_id
@app.middleware("http")
async def add_request_id(request: Request, call_next):
    # 调用路径函数之前，创建reqeust_id并保存
    set_request_id(uuid.uuid4())
    # 调用路径函数
    response = await call_next(request)
    # 调用路径函数之后
    return response