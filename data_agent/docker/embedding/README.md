# Embedding 模型目录

`docker-compose.yaml` 中 `embedding` 服务会把本目录下的 `bge-large-zh-v1.5`
挂载到容器的 `/models/bge-large-zh-v1.5`，用于 text-embeddings-inference 提供向量化服务。

模型文件体积较大（约 1.3 GB），未纳入版本库。使用前请将 `BAAI/bge-large-zh-v1.5`
的模型文件放置到本目录：

```
docker/embedding/bge-large-zh-v1.5/
├── config.json
├── config_sentence_transformers.json
├── modules.json
├── pytorch_model.bin
├── sentence_bert_config.json
├── special_tokens_map.json
├── tokenizer.json
├── tokenizer_config.json
├── 1_Pooling/config.json
└── vocab.txt
```

下载方式（任选其一）：

```bash
# uv 环境已安装 huggingface-hub
uv run huggingface-cli download BAAI/bge-large-zh-v1.5 \
  --local-dir docker/embedding/bge-large-zh-v1.5
```

```bash
# 使用 modelscope
uv run python -c "from modelscope import snapshot_download; \
snapshot_download('BAAI/bge-large-zh-v1.5', local_dir='docker/embedding/bge-large-zh-v1.5')"
```

放置完成后执行 `docker compose up -d embedding` 即可。
