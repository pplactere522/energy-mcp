import sqlite3
import random
import time
from datetime import datetime, timedelta
from seed_utils import device_ids, fields, users, format_eta
import bcrypt

conn = sqlite3.connect("readings.db")
cursor = conn.cursor()

cursor.execute('''
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uid TEXT NOT NULL,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'customer',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
''')

cursor.execute('SELECT COUNT(*) FROM users')
if cursor.fetchone()[0] > 0:
    print('Users already seeded, skipping')
    conn.close()
    

for u in users:
    password_hash = bcrypt.hashpw(u['password'].encode(), bcrypt.gensalt()).decode()
    cursor.execute(
        'INSERT INTO users (uid, username, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
        (u['uid'], u['username'], u['email'], password_hash, u['role'])
    )
    print(f"Seeded user: {u['username']}")


cursor.execute("DROP TABLE IF EXISTS histlog")
cursor.execute("""
    CREATE TABLE histlog (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uid TEXT,
        device_id TEXT,
        field TEXT,
        measurement TEXT,
        dst INTEGER,
        value REAL,
        timestamp TEXT
    )
""")

cursor.execute("""
    CREATE TABLE IF NOT EXISTS device_latest (
        uid TEXT,
        device_id TEXT,
        field TEXT,
        value REAL,
        timestamp TEXT,
        PRIMARY KEY (uid, device_id, field)
    )
""")

cursor.execute("""
    CREATE TABLE IF NOT EXISTS device_anomaly_summary (
        uid TEXT,
        device_id TEXT,
        month TEXT,  -- "2026-03"
        voltage_anomalies INTEGER,
        pf_anomalies INTEGER,
        PRIMARY KEY (uid, device_id, month)
    )
""")


cursor.execute("""
    CREATE TABLE IF NOT EXISTS devices (
        uid TEXT,
        device_id TEXT,
        name TEXT,
        serial TEXT,
        location TEXT,
        install_date TEXT,
        PRIMARY KEY (uid, device_id)
    )
""")

install_date = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
counter = 1

for uid, devices in device_ids.items():
    for device_id in devices:
        name = f"dev_{counter:02d}"
        serial = f"{counter:08d}"
        cursor.execute("""
            INSERT INTO devices (uid, device_id, name, serial, location, install_date)
            VALUES (?, ?, ?, ?, ?, ?)
        """, [uid, device_id, name, serial, "New York", install_date])
        counter += 1

cursor.execute("""
    CREATE TABLE IF NOT EXISTS device_fields (
        uid TEXT,
        device_id TEXT,
        field TEXT,
        PRIMARY KEY (uid, device_id, field)
    )
""")

# the three fields you always filter on
cursor.execute("CREATE INDEX idx_histlog_uid_device_field_ts ON histlog(uid, device_id, field, timestamp)")
cursor.execute("CREATE INDEX idx_histlog_timestamp ON histlog(timestamp)")
cursor.execute("CREATE INDEX idx_histlog_measurement ON histlog(measurement)")

measurement_types = ["load_short"]

start = datetime(2025, 1, 1, 0, 0, 0)
end   = datetime(2026, 3, 31, 23, 45, 0)

print("Seeding database...")
current_time = start
row_count = 0
step_count = 0

interval_minutes = 15
total_steps = int(((end - start).total_seconds() / (interval_minutes * 60))) + 1
total_devices = sum(len(devices) for devices in device_ids.values())
total_rows = total_steps * total_devices * len(measurement_types) * len(fields)
seed_start = time.time()

while current_time <= end:
    ts  = current_time.strftime("%Y-%m-%d %H:%M:%S")
    dst = 1 if current_time.month == 3 and current_time.day >= 8 else 0

    for uid, devices in device_ids.items():
        for device_id in devices:            
            for measurement in measurement_types:
                for field, (low, high) in fields.items():
                    value = round(random.uniform(low, high), 4)
                    cursor.execute(
                        "INSERT INTO histlog (uid, device_id, field, measurement, dst, value, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        (uid, device_id, field, measurement, dst, value, ts)
                    )
                    row_count += 1

    current_time += timedelta(minutes=15)
    step_count += 1

    elapsed = time.time() - seed_start
    rate = row_count / elapsed if elapsed > 0 else 0
    remaining_rows = total_rows - row_count
    eta = remaining_rows / rate if rate > 0 else 0
    percent = (step_count / total_steps) * 100
    print(
        f"\rSeeding histlog: {step_count}/{total_steps} ({percent:5.1f}%) "
        f"rows={row_count}/{total_rows} eta={format_eta(eta)}",
        end="",
        flush=True,
    )

print()

cursor.execute("""
        INSERT OR REPLACE INTO device_latest (uid, device_id, field, value, timestamp)
        SELECT uid, device_id, field, value, timestamp
        FROM histlog h1
        WHERE measurement = 'load_short'
        AND timestamp = (
            SELECT MAX(timestamp) FROM histlog h2
            WHERE h2.uid = h1.uid
            AND h2.device_id = h1.device_id
            AND h2.field = h1.field
        );
""")


print("Populating device_anomaly_summary...")

cursor.execute("""
    INSERT OR REPLACE INTO device_anomaly_summary 
        (uid, device_id, month, voltage_anomalies, pf_anomalies)
    SELECT 
        uid,
        device_id,
        strftime('%Y-%m', timestamp) as month,
        SUM(CASE 
            WHEN field LIKE 'readings.voltage.%' 
            AND (value < 108 OR value > 132) 
            THEN 1 ELSE 0 
        END) as voltage_anomalies,
        SUM(CASE 
            WHEN field LIKE 'readings.powerfactor.%' 
            AND value < 0.90 
            THEN 1 ELSE 0 
        END) as pf_anomalies
    FROM histlog
    GROUP BY uid, device_id, strftime('%Y-%m', timestamp)
""")

print("Done - anomaly summary populated")

print("Populating device_fields...")
for uid, devices in device_ids.items():
    for device_id in devices:
        for field in fields.keys():
            cursor.execute("""
                INSERT OR REPLACE INTO device_fields (uid, device_id, field)
                VALUES (?, ?, ?)
            """, [uid, device_id, field])
conn.commit()
print("Done - device_fields populated")

conn.commit()
conn.close()
print("Database seeded!")