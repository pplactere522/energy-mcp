import sqlite3
import random
from datetime import datetime, timedelta

conn = sqlite3.connect("readings.db")
cursor = conn.cursor()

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


cursor.execute("""
INSERT INTO devices (uid, device_id, name, serial, location, install_date) 
VALUES 
    ('u001', 'b9cb85ef-7837-405a-9238-d09d4b40d52a', 'dev_01', '00000001', 'New York', '2022-01-01 00:00:00'),
    ('u001', '6e395331-9e73-4df7-a279-062d8a5a60ab', 'dev_02', '00000002', 'New York', '2022-01-01 00:00:00'),
    ('u001', 'b44e5469-9dbe-47f0-9cb8-1e70c8af4c20', 'dev_03', '00000003', 'New York', '2022-01-01 00:00:00'),
    ('u001', 'ecb1e3ec-fcf5-400d-b923-5551441a2439', 'dev_04', '00000004', 'New York', '2022-01-01 00:00:00'),
    ('u001', 'ebd9c887-c458-4fd1-9a50-3c4befb63451', 'dev_05', '00000005', 'New York', '2022-01-01 00:00:00'),
    ('u001', 'f4fbc8f1-e2ad-4362-9d54-60cc760f059c', 'dev_06', '00000006', 'New York', '2022-01-01 00:00:00'),
    ('u001', '3abc4b55-0a51-46e4-9172-1a424813f459', 'dev_07', '00000007', 'New York', '2022-01-01 00:00:00'),
    ('u001', '23366d2d-61d6-4c75-9f09-eca092ff75b6', 'dev_08', '00000008', 'New York', '2022-01-01 00:00:00'),
    ('u001', 'e0aea8a2-f429-4092-b419-e1ecdd9ac3b2', 'dev_09', '00000009', 'New York', '2022-01-01 00:00:00'),
    ('u001', '0b39d3c4-04b5-48e9-9591-4b4a8ed7e47b', 'dev_10', '00000010', 'New York', '2022-01-01 00:00:00'),
    ('u001', 'b8715692-e4fb-456b-9c31-aed5efb339f4', 'dev_11', '00000011', 'New York', '2022-01-01 00:00:00'),
    ('u002', '391f48d3-cd1a-4312-9364-b0739835d6fb', 'dev_12', '00000012', 'New York', '2022-01-01 00:00:00'),
    ('u002', '3e451fdb-8228-46b4-8257-92ce0a9c8b2c', 'dev_13', '00000013', 'New York', '2022-01-01 00:00:00'),
    ('u002', '60b6ee71-e1c7-4a92-ae0c-bd74ebaec0c2', 'dev_14', '00000014', 'New York', '2022-01-01 00:00:00'),
    ('u002', 'a01279bf-271d-47f8-acc4-fd38cb013a75', 'dev_15', '00000015', 'New York', '2022-01-01 00:00:00'),
    ('u003', '3f7c2549-b7a6-4318-b107-c1900cba938e', 'dev_16', '00000016', 'New York', '2022-01-01 00:00:00'),
    ('u003', 'c63b43fc-7b08-43b4-a83a-2433a8d39e9c', 'dev_17', '00000017', 'New York', '2022-01-01 00:00:00'),
    ('u003', '9fe7cf44-aa55-47d8-a069-222af4250f8d', 'dev_18', '00000018', 'New York', '2022-01-01 00:00:00'),
    ('u004', '2a1c2522-72a8-44e9-a2dd-2364e5992edb', 'dev_19', '00000019', 'New York', '2022-01-01 00:00:00'),
    ('u004', '549122c6-4429-4cbb-ba80-f6b5424dbd5b', 'dev_20', '00000020', 'New York', '2022-01-01 00:00:00');
""")

# the three fields you always filter on
cursor.execute("CREATE INDEX idx_histlog_uid_device_field_ts ON histlog(uid, device_id, field, timestamp)")
cursor.execute("CREATE INDEX idx_histlog_timestamp ON histlog(timestamp)")
cursor.execute("CREATE INDEX idx_histlog_measurement ON histlog(measurement)")



uids       = ["u001", "u002", "u003", "u004"]
device_ids = {
    "u001": 
    [
        "b9cb85ef-7837-405a-9238-d09d4b40d52a",
        "6e395331-9e73-4df7-a279-062d8a5a60ab",
        "b44e5469-9dbe-47f0-9cb8-1e70c8af4c20",
        "ecb1e3ec-fcf5-400d-b923-5551441a2439",
        "ebd9c887-c458-4fd1-9a50-3c4befb63451",
        "f4fbc8f1-e2ad-4362-9d54-60cc760f059c",
        "3abc4b55-0a51-46e4-9172-1a424813f459",
        "23366d2d-61d6-4c75-9f09-eca092ff75b6",
        "e0aea8a2-f429-4092-b419-e1ecdd9ac3b2",
        "0b39d3c4-04b5-48e9-9591-4b4a8ed7e47b",
        "b8715692-e4fb-456b-9c31-aed5efb339f4",
    ], 
    "u002": 
    [
        "391f48d3-cd1a-4312-9364-b0739835d6fb",
        "3e451fdb-8228-46b4-8257-92ce0a9c8b2c",
        "60b6ee71-e1c7-4a92-ae0c-bd74ebaec0c2",
        "a01279bf-271d-47f8-acc4-fd38cb013a75",
    ], 
    "u003": 
    [
        "3f7c2549-b7a6-4318-b107-c1900cba938e",
        "c63b43fc-7b08-43b4-a83a-2433a8d39e9c",
        "9fe7cf44-aa55-47d8-a069-222af4250f8d",
    ],
    "u004":
    [
        "2a1c2522-72a8-44e9-a2dd-2364e5992edb",
        "549122c6-4429-4cbb-ba80-f6b5424dbd5b",
    ]}

measurement_types = ["load_short"]

fields = {
    "readings.voltage.a":    (118, 245),
    "readings.voltage.b":    (118, 245),
    "readings.voltage.c":    (118, 245),
    "readings.current.a":     (0, 20),
    "readings.current.b":     (0, 20),
    "readings.current.c":     (0, 20),
    "readings.frequency":     (59.8, 60.2),
    "readings.watts.total":     (0, 5000),
    "readings.powerfactor.total": (0.7, 1.0),
    "energy.wh.q14":          (0, 1000),
    "energy.wh.q23":          (0, 1000),
    "energy.varh.q12":         (0, 1000),
    "energy.varh.q34":         (0, 1000),
    "energy.vah.q1234":         (0, 1000),
    "energy.interval.wh.q14":          (0, 1000),
    "energy.interval.wh.q23":          (0, 1000),
    "energy.interval.varh.q12":         (0, 1000),
    "energy.interval.varh.q34":         (0, 1000),
    "energy.interval.var.q1234":         (0, 1000),
    "demand.interval.wh.q14":          (0, 1000),
    "demand.interval.wh.q23":          (0, 1000),
    "demand.interval.varh.q12":         (0, 1000),
    "demand.interval.varh.q34":         (0, 1000),
    "demand.interval.var.q1234":         (0, 1000),    
    "demand.watt.pos.total":         (0, 1000),
    "demand.watt.neg.total":         (0, 1000),
    "demand.var.pos.total":         (0, 1000),
    "demand.var.neg.total":         (0, 1000),
    "demand.va.total":         (0, 1000),
    "thd.voltage.a": (0, 100),
    "thd.voltage.b": (0, 100),
    "thd.voltage.c": (0, 100),
    "thd.current.a": (0, 100),
    "thd.current.b": (0, 100),
    "thd.current.c": (0, 100),
}

start = datetime(2025, 1, 1, 0, 0, 0)
end   = datetime(2026, 3, 31, 23, 45, 0)

print("Seeding database...")
current_time = start
row_count = 0

while current_time <= end:
    ts  = current_time.strftime("%Y-%m-%d %H:%M:%S")
    dst = 1 if current_time.month == 3 and current_time.day >= 8 else 0

    for uid in uids:
        for device_id in device_ids[uid]:
            for measurement in measurement_types:
                for field, (low, high) in fields.items():
                    value = round(random.uniform(low, high), 4)
                    cursor.execute(
                        "INSERT INTO histlog (uid, device_id, field, measurement, dst, value, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        (uid, device_id, field, measurement, dst, value, ts)
                    )
                    row_count += 1

    current_time += timedelta(minutes=15)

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

conn.commit()
conn.close()
print("Database seeded!")