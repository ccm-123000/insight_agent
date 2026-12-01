from typing import Optional
from app.conf.app_config import EmbeddingConfig, app_config
from langchain_huggingface import HuggingFaceEndpointEmbeddings


class EmbeddingClientManager:
    def __init__(self, app_config: EmbeddingConfig):
        self.config = app_config
        self.client: Optional[HuggingFaceEndpointEmbeddings] = None

    def _get_url(self):
        return f"http://{self.config.host}:{self.config.port}"

    def init(self):
        self.client = HuggingFaceEndpointEmbeddings(model=self._get_url())


embedding_client_manager = EmbeddingClientManager(app_config.embedding)
