import os
import chromadb
from pypdf import PdfReader
from docx import Document
from sentence_transformers import SentenceTransformer

# Note using llama index would require less code but this is to learn:
# LlamaIndex pros:
# Much less code
# Handles more file types automatically
# SimpleDirectoryReader reads PDFs, docx, txt, markdown and more out of the box
# More sophisticated chunking with SentenceSplitter — splits on sentence boundaries instead of raw character count which is smarter

# Our code pros:
# You understand exactly what's happening at each step
# No extra dependency
# More control
# initialize chroma and embedding model

client = chromadb.PersistentClient(path="./db/chroma_db")
collection = client.get_or_create_collection(name="docs")
model = SentenceTransformer("all-MiniLM-L6-v2")

def read_pdf(filepath): 
    reader = PdfReader(filepath)
    text = ""
    for page in reader.pages:
        text += page.extract_text()
    return text

def read_docx(filepath):
    doc = Document(filepath)
    text = ""
    for paragraph in doc.paragraphs:
        text += paragraph.text + "\n"
    return text

def chunk_text(text, chunk_size=500, overlap=50):
    chunks = []
    start = 0
    while start < len(text):
        end = start + chunk_size
        chunks.append(text[start:end])
        start = end - overlap
    return chunks

def ingest_file(filepath):
    filename = os.path.basename(filepath)
    ext = os.path.splitext(filepath)[1].lower()

    # check if already ingested
    existing = collection.get(where={"source": filename})
    if len(existing["ids"]) > 0:
        print(f"Skipping {filename} - already ingested")
        return
    
    print(f"Processing {filename}...")

    if ext == ".pdf":
        text = read_pdf(filepath)
    elif ext == ".docx":
        text = read_docx(filepath)
    elif ext == ".txt":
        with open(filepath, "r") as f:
            text = f.read()
    else:
        print(f"  Skipping unsupported file type: {ext}")
        return
    
    chunks = chunk_text(text)
    print(f"  Split into {len(chunks)} chunks")

    for i, chunk in enumerate(chunks):
        print(f"    Embedding chunk {i+1}/{len(chunks)}", end="\r")
        embedding = model.encode(chunk).tolist()
        collection.add(
            ids=[f"{filename}_chunk_{i}"],
            embeddings=[embedding],
            documents=[chunk],
            metadatas=[{"source": filename, "chunk": i}]
        )
    print(f"    All {len(chunks)} chunks embedded and stored.")
    print(f"  Done!")

# ingest all files in docs folder
docs_folder = "rag_docs"
all_files = [f for f in os.listdir(docs_folder) if os.path.isfile(os.path.join(docs_folder, f))]
total_files = len(all_files)
print(f"Found {total_files} files in {docs_folder}")
for idx, filename in enumerate(all_files, 1):
    print(f"\n[{idx}/{total_files}] Starting {filename}")
    filepath = os.path.join(docs_folder, filename)
    ingest_file(filepath)

print(f"\nAll done! Collection has {collection.count()} chunks total.")