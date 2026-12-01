from qdrant_client import AsyncQdrantClient, models
from app.conf.app_config import app_config
from app.models.qdrant.column_info_qdrant import ColumnInfoQdrant


class ColumnQdrantRepository:
    """
    对字段信息进行qdrant向量化操作的持久层类
    """
    collection_name = "data_agent_column"

    def __init__(self,client:AsyncQdrantClient):
        self.client = client

    async def ensure_collection(self):
        """
        验证向量集合是否存在
        :return:
        """

        if not await self.client.collection_exists(collection_name=self.collection_name):
            await self.client.create_collection(
                collection_name=self.collection_name,
                vectors_config=models.VectorParams(size=app_config.qdrant.embedding_size,distance=models.Distance.COSINE),
            )

    async def upsert_column_embeddings(self, ids: list[str], embeddings: list[list[float]],
                                       payloads: list[ColumnInfoQdrant], batch_size: int = 10):
        """
        写入数据到qdrant
        :param ids:
        :param embeddings:
        :param payloads:
        :param batch_size:
        :return:
        """

        #合并要保存的数据
        zipped = list(zip(ids, embeddings,payloads))

        for i in range(0, len(zipped), batch_size):
            batch_zipped = zipped[i:i + batch_size]
            points = [
                models.PointStruct(
                    id=id,
                    vector=embdding,
                    payload=payload,
                )
                for id, embdding,payload in batch_zipped
            ]
            await self.client.upsert(collection_name=self.collection_name, points=points)

    async def search(self, embedding: list[float], score_threshold: float = 0.6, limit: int = 5) -> list[
        ColumnInfoQdrant]:

        # 使用qdrant客户端对象查询指定向量的匹配结果
        results = await self.client.query_points(
            collection_name=self.collection_name,
            query=embedding,
            score_threshold=score_threshold,
            limit=limit
        )

        # 解析获取pointStruct的payload负载结果
        return [point.payload for point in results.points]