# test_rag.py
import chromadb
from sentence_transformers import SentenceTransformer

client = chromadb.PersistentClient(path="./db/chroma_db")
collection = client.get_or_create_collection(name="docs")

print(f"Total chunks in collection: {collection.count()}")

model = SentenceTransformer("all-MiniLM-L6-v2")
query_embedding = model.encode("how do I read my bill").tolist()

results = collection.query(
    query_embeddings=[query_embedding],
    n_results=3
)

print("\nTop 3 results:")
for doc, meta in zip(results["documents"][0], results["metadatas"][0]):
    print(f"  Source: {meta['source']}")
    print(f"  Text: {doc[:100]}...")
    print()