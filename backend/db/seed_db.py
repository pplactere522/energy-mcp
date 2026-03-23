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

# the three fields you always filter on
cursor.execute("CREATE INDEX idx_histlog_uid_device_field_ts ON histlog(uid, device_id, field, timestamp)")
cursor.execute("CREATE INDEX idx_histlog_timestamp ON histlog(timestamp)")
cursor.execute("CREATE INDEX idx_histlog_measurement ON histlog(measurement)")


uids = ["u001", "u002", "u003"]
device_ids = {"u001": ["dev001", "dev002"], "u002": ["dev003"], "u003": ["dev004"], "u004": ["dev005"]}

measurement_types = ["load_short"]

fields = {
    "readings.voltage.an":    (118, 245),
    "readings.voltage.bn":    (118, 245),
    "readings.voltage.cn":    (118, 245),
    "readings.current.a":     (0, 20),
    "readings.current.b":     (0, 20),
    "readings.current.c":     (0, 20),
    "frequency":              (59.8, 60.2),
    "readings.watts.q14":     (0, 5000),
    "readings.watts.q23":     (0, 5000),
    "energy.wh.q14":          (0, 1000),
    "energy.wh.q23":          (0, 1000),
    "energy.vah.q14":         (0, 1000),
    "energy.vah.q23":         (0, 1000),
    "readings.powerfactor.a": (0.7, 1.0),
    "readings.powerfactor.b": (0.7, 1.0),
    "readings.powerfactor.c": (0.7, 1.0),
    "pressure":               (29.0, 31.0),
    "cost":                   (0.10, 0.50),
    "humidity":               (20, 90),
    "windspeed":              (0, 60),
    "pulse.input.1":          (0, 1),
    "pulse.input.2":          (0, 1),
    "pulse.input.3":          (0, 1),
    "pulse.input.4":          (0, 1),
    "pulse.input.5":          (0, 1),
    "pulse.input.6":          (0, 1),
    "pulse.input.7":          (0, 1),
    "pulse.input.8":          (0, 1),
}

start = datetime(2022, 1, 1, 0, 0, 0)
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
conn.commit()
conn.close()
print("Database seeded!")