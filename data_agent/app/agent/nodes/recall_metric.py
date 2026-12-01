import asyncio

from langchain_core.output_parsers import JsonOutputParser
from langchain_core.prompts import PromptTemplate
from langgraph.runtime import Runtime
from app.agent.context import DataAgentContext
from app.agent.llm import llm
from app.agent.state import DataAgentState
from app.core.log import logger
from app.models.qdrant.metric_info_qdrant import MetricInfoQdrant
from prompt.prompt_loader import load_prompt

async def recall_metric(state:DataAgentState,runtime:Runtime[DataAgentContext]):
    """
    召回指标信息的节点
    """
    await asyncio.sleep(1)
    #获取流对象
    writer = runtime.stream_writer
    #输出进度信息
    writer({"stage":"召回指标信息"})

    try:
        #获取用户问题
        query = state["query"]
        #获取关键词
        keywords = state["keywords"]
        #获取向量转换对象
        embedding_client = runtime.context["embedding_client"]
        #获取指标向量召回repository
        metric_qdrant_repository = runtime.context["metric_qdrant_repository"]

        #1.扩展关键字
        #1.1 提示词模板
        prompt = PromptTemplate(template=load_prompt("extend_keywords_for_metric_recall"),input_variables=["query"])
        #1.2 构建输出解析器
        output_parser= JsonOutputParser()
        #1.3 构建chain链
        chain = prompt | llm | output_parser
        #1.4 执行链
        result = await chain.ainvoke({"query":query})

        #1.5 去重合并关键词
        keywords = list(set(result+keywords))

        #定义去重返回指标字典
        recall_metric_map:dict[str,MetricInfoQdrant] = {}

        #2.召回指标
        for keyword in keywords:
            #2.1 转向量
            embedding = await embedding_client.aembed_query(keyword)
            #2.2 根据向量查询qdrant
            payloads:list[MetricInfoQdrant] = await metric_qdrant_repository.search(embedding)

            #2.3 去重
            for payload in payloads:
                #获取指标id
                metric_id = payload["id"]
                # 判断是否已经存在召回指标列表中
                if metric_id not in recall_metric_map:
                    # 收集指标
                    recall_metric_map[metric_id] = payload

        # 处理返回结果
        recall_metric: list[MetricInfoQdrant] = list(recall_metric_map.values())

        logger.info(f"召回指标成功:{list(recall_metric_map.keys())}")

        return {"recall_metric": recall_metric}

    except Exception as e:
        logger.error(f"召回指标异常：{str(e)}")
        raise
