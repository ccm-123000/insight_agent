from elasticsearch import AsyncElasticsearch
from app.models.es.value_info_es import ValueInfoEs

class ValueESRepository:
    """
    es持久层类，为字段信息进行保存全文检索
    """

    es_index_name = "data_agent_values2"

    es_index_mappings = {
        "dynamic": False,
        "properties": {
            "id": {"type": "keyword"},
            "value": {"type": "text", "analyzer": "ik_max_word", "search_analyzer": "ik_smart"},
            "type": {"type": "keyword"},
            "column_id": {"type": "keyword"},
            "column_name": {"type": "keyword"},
            "table_id": {"type": "keyword"},
            "table_name": {"type": "keyword"},
        }
    }
    def __init__(self,client):
        self.client = client

    async def ensure_index(self):
        """
        确保集合是否存在
        :return:
        """

        if not await self.client.indices.exists(index=self.es_index_name):
            await self.client.indices.create(
                index=self.es_index_name,
                mappings = self.es_index_mappings
                )

    async def upsert_values(self,value_info:list[ValueInfoEs],batch_size:int=20):
        """
        写入数据到es
        :param value_info:
        :param batch:
        :return:
        """

        for i in range(0,len(value_info),batch_size):
            batch_value_infos = value_info[i:i+batch_size]
            operations = []
            for value_info in batch_value_infos:
                operations.append({
                    "_index": {
                        "index":self.es_index_name
                    }

                })
                operations.append(value_info)

            #保存数据
            await self.client.bulk(operations=operations)

    async def search(self, keyword: str, threshold: float = 0.6, limit: int = 5) -> list[ValueInfoEs]:
        """
        根据关键字keyword 在es中全文检索字段值数据
        :param keyword:
        :param threshold:
        :param limit:
        :return: list[ValueInfoES]
        """
        # 1.请求es的查询接口进行match查询
        result = await self.client.search(
            index=self.es_index_name,
            query={
                "match": {
                    "value": keyword
                }
            },
            min_score=threshold,
            size=limit,
        )
        # 2.解析查询结果
        return [hit['_source'] for hit in result["hits"]["hits"]]