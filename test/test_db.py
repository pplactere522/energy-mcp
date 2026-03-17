import sqlite3
conn = sqlite3.connect("db/readings.db")
cursor = conn.cursor()

# check table structure
cursor.execute("SELECT * FROM histlog LIMIT 5")
for row in cursor.fetchall():
    print(row)

print()

# check counts per measurement type
cursor.execute("SELECT measurement, COUNT(*) FROM histlog GROUP BY measurement")
for row in cursor.fetchall():
    print(row)

conn.close()