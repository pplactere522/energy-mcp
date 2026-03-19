# add to test/ folder as test_pqwave.py
import sqlite3
import json

conn = sqlite3.connect("db/readings.db")
cursor = conn.cursor()

# check wave_log structure
print("=== wave_log sample ===")
cursor.execute("SELECT id, uid, device_id, trigger_type, duration, sample_rate, rms_van FROM wave_log LIMIT 3")
for row in cursor.fetchall():
    print(row)

print()

# check samples are valid JSON arrays
print("=== sample data check ===")
cursor.execute("SELECT id, samples_van FROM wave_log LIMIT 1")
row = cursor.fetchone()
samples = json.loads(row[1])
print(f"Event ID: {row[0]}")
print(f"Sample count: {len(samples)}")
print(f"First 5 samples: {samples[:5]}")

print()

# check pq_log
print("=== pq_log sample ===")
cursor.execute("SELECT * FROM pq_log LIMIT 3")
for row in cursor.fetchall():
    print(row)

conn.close()