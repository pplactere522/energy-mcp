import sqlite3
from datetime import datetime

conn = sqlite3.connect("backend/db/readings.db")
cursor = conn.cursor()

# check voltage out of range
cursor.execute("""
    SELECT COUNT(*) FROM histlog 
    WHERE uid = 'u001' 
    AND field = 'readings.voltage.an'
    AND (value < 108 OR value > 132)
    AND timestamp >= '2026-03-01'
""")
print(f"Voltage anomalies: {cursor.fetchone()[0]}")

# check low power factor
cursor.execute("""
    SELECT AVG(value) FROM histlog 
    WHERE uid = 'u001' 
    AND field = 'readings.powerfactor.a'
    AND timestamp >= '2026-03-01'
""")
print(f"Avg power factor: {cursor.fetchone()[0]}")

conn.close()