import sqlite3
conn = sqlite3.connect("backend/db/readings.db")
cursor = conn.cursor()

cursor.execute("SELECT name FROM sqlite_master WHERE type='device_latest'")
print(cursor.fetchall())

cursor.execute("""
SELECT * FROM devices
""")

for row in cursor.fetchall():
    print(row)




   

# # check table structure
# cursor.execute("SELECT * FROM histlog LIMIT 5")
# for row in cursor.fetchall():
#     print(row)

# print()

# # check counts per measurement type
# cursor.execute("SELECT measurement, COUNT(*) FROM histlog GROUP BY measurement")
# for row in cursor.fetchall():
#     print(row)

# conn.close()


# import sqlite3
# conn = sqlite3.connect('db/readings.db')
# cursor = conn.cursor()
# cursor.execute("SELECT name, sql FROM sqlite_master WHERE type='index'")
# for row in cursor.fetchall():
#     print(row)

conn.close()