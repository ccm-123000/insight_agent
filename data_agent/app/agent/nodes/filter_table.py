import yaml
from langchain_core import output_parsers
from langchain_core.output_parsers import JsonOutputParser
from langchain_core.prompts import PromptTemplate
from langgraph.runtime import Runtime

from app.agent.context import DataAgentContext
from app.agent.llm import llm
from app.agent.state import DataAgentState, TableInfoState
from app.core.log import logger
from prompt.prompt_loader import load_prompt


async def filter_table(state:DataAgentState,runtime:Runtime[DataAgentContext]):
		"""
		过滤表信息
		"""
		#获取流对象
		writer = runtime.stream_writer
		#输出进度信息
		writer({"stage":"过滤表信息"})

		try:
			#获取用户问题
			query = state["query"]
			#获取表信息
			table_infos:list[TableInfoState] = state["table_infos"]
			#定义模板
			prompt = PromptTemplate(template=load_prompt("filter_table_info"),input_variables=["query","table_infos"])
			#定义解析器
			output_parsers = JsonOutputParser()
			#执行链
			chain = prompt | llm | output_parsers
			# 获取结果
			result = await chain.ainvoke({"query":query,"table_infos":yaml.dump(table_infos,allow_unicode=True,sort_keys=False)})

			# 循环遍历合并表信息，根据业务相关结果，剔除信息
			for table_info in table_infos[:]:
				#获取表id
				table_name = table_info["name"]
				#判断是否与业务相关
				if table_name not in result:
					table_infos.remove(table_info)
				else:
					#获取模型的字段
					result_column = result[table_name]
					for column_info in table_info["columns"][:]:
						column_name = column_info["name"]
						if column_name not in result_column:
							table_info["columns"].remove(column_info)

			logger.info(f"过滤表成功：{table_infos}")

			return {"table_infos": table_infos}


		except Exception as e:
			logger.error(f"过滤表异常:{str(e)}")
			raise

