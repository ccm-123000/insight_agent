from aiohttp import payload
from qdrant_client import AsyncQdrantClient,models
from sqlalchemy.dialects.oracle import vector

from app.conf.app_config import app_config
from app.models.qdrant.metric_info_qdrant import MetricInfoQdrant


class MetricQdrantRepository:
    """
    对指标信息进行qdrant向量化操作的持久层类
    """
    collection_name: str = "data-agent_metric2"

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
                                       payloads: list[MetricInfoQdrant], batch_size: int = 10):
        """
        写入数据到qdrant
        :param ids:
        :param embeddings:
        :param payloads:
        :param batch_size:
        :return:
        """

        #合并数据
        zipped = list(zip(ids, embeddings,payloads))

        for i in range(0, len(zipped), batch_size):
            batch_zipped = zipped[i:i + batch_size]
            points = [
                models.PointStruct(
                    id=id,
                    vector=embdding,
                    payload=payload
                )
                for id, embdding, payload in batch_zipped
            ]

            await self.client.upsert(collection_name=self.collection_name,points=points)

    async def search(self, embedding: list[float], limit: int = 10):
        """
        根据指标召回指标向量
        :param embedding:
        :return:
        """
        # Search for nearest neighbors
        points = await self.client.query_points(
            collection_name=self.collection_name,
            query=embedding,
            score_threshold=0.6,
            limit=limit
        )

        return [point.payload for point in points.points]
