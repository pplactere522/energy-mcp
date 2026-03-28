import sqlite3
import json
import random
import numpy as np
from datetime import datetime, timedelta

conn = sqlite3.connect("readings.db")
cursor = conn.cursor()

cursor.execute("DROP TABLE IF EXISTS wave_log")
cursor.execute("DROP TABLE IF EXISTS pq_log")

cursor.execute("""
    CREATE TABLE wave_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uid TEXT,
        device_id TEXT,
        start_time TEXT,
        end_time TEXT,
        duration REAL,
        trigger_time TEXT,
        trigger_type TEXT,
        sample_rate INTEGER,
        frequency REAL,
        rms_van REAL,
        rms_vbn REAL,
        rms_vcn REAL,
        rms_ia REAL,
        rms_ib REAL,
        rms_ic REAL,
        samples_van TEXT,
        samples_vbn TEXT,
        samples_vcn TEXT,
        samples_ia TEXT,
        samples_ib TEXT,
        samples_ic TEXT
    )
""")

cursor.execute("""
    CREATE TABLE pq_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uid TEXT,
        device_id TEXT,
        start_time TEXT,
        duration REAL,
        exception_type TEXT,
        exception_percent REAL,
        pq_threshold REAL
    )
""")

cursor.execute("CREATE INDEX idx_wavelog_uid_device ON wave_log(uid, device_id)")
cursor.execute("CREATE INDEX idx_wavelog_start_time ON wave_log(start_time)")
cursor.execute("CREATE INDEX idx_wavelog_trigger_type ON wave_log(trigger_type)")

cursor.execute("CREATE INDEX idx_pqlog_uid_device ON pq_log(uid, device_id)")
cursor.execute("CREATE INDEX idx_pqlog_start_time ON pq_log(start_time)")
cursor.execute("CREATE INDEX idx_pqlog_exception_type ON pq_log(exception_type)")


def generate_waveform(samples_per_cycle, frequency, amplitude, phase_offset=0, 
                      distortion=0.05, event_type=None, event_start=None, event_end=None):
    """Generate a realistic waveform with optional distortion and event"""
    t = np.linspace(0, 2 / frequency, samples_per_cycle * 2)  # 2 cycles
    
    # fundamental
    wave = amplitude * np.sin(2 * np.pi * frequency * t + phase_offset)
    
    # add harmonics for distortion (3rd, 5th, 7th)
    wave += (distortion * amplitude) * np.sin(2 * np.pi * 3 * frequency * t)
    wave += (distortion * 0.5 * amplitude) * np.sin(2 * np.pi * 5 * frequency * t)
    wave += (distortion * 0.3 * amplitude) * np.sin(2 * np.pi * 7 * frequency * t)
    
    # apply event if specified
    if event_type and event_start and event_end:
        event_slice = slice(event_start, event_end)
        if event_type == "sag":
            wave[event_slice] *= 0.7   # 30% voltage reduction
        elif event_type == "swell":
            wave[event_slice] *= 1.15  # 15% voltage increase
        elif event_type == "interruption":
            wave[event_slice] *= 0.05  # near zero
    
    return wave.tolist()

def calculate_rms(samples):
    return round(float(np.sqrt(np.mean(np.array(samples) ** 2))), 4)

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
trigger_types   = ["threshold", "manual", "digital"]
exception_types = ["sag", "swell", "interruption", "overvoltage", "undervoltage"]
sample_rates    = [64, 128, 256]
frequency       = 60.0

start_date = datetime(2025, 1, 1)

print("Seeding wave_log and pq_log...")

wave_count = 0
pq_count   = 0

for day in range(1540):
    current_date = start_date + timedelta(days=day)
    
    for uid in uids:
        for device_id in device_ids[uid]:
            # generate 1-3 waveform events per device per day
            num_events = random.randint(1, 3)
            for _ in range(num_events):
                sample_rate    = random.choice(sample_rates)
                samples_per_cycle = sample_rate
                trigger_type   = random.choice(trigger_types)
                event_type     = random.choice(["sag", "swell", None, None])
                
                # event timing
                hour        = random.randint(0, 23)
                minute      = random.randint(0, 59)
                second      = random.randint(0, 59)
                start_time  = current_date.replace(hour=hour, minute=minute, second=second)
                duration_ms = random.uniform(50, 500)
                end_time    = start_time + timedelta(milliseconds=duration_ms)
                trigger_time = start_time + timedelta(milliseconds=random.uniform(0, duration_ms))

                # event location in samples
                total_samples = samples_per_cycle * 2
                event_start   = random.randint(0, total_samples // 3)
                event_end     = event_start + random.randint(10, total_samples // 3)

                # generate all 6 channels
                # voltages ~120V per phase, 120 degrees apart
                van = generate_waveform(samples_per_cycle, frequency, 169.7, 0,           event_type=event_type, event_start=event_start, event_end=event_end)
                vbn = generate_waveform(samples_per_cycle, frequency, 169.7, -2.094,      event_type=event_type, event_start=event_start, event_end=event_end)
                vcn = generate_waveform(samples_per_cycle, frequency, 169.7, 2.094,       event_type=event_type, event_start=event_start, event_end=event_end)
                ia  = generate_waveform(samples_per_cycle, frequency, 14.14, -0.3,  0.08)
                ib  = generate_waveform(samples_per_cycle, frequency, 14.14, -2.394, 0.08)
                ic  = generate_waveform(samples_per_cycle, frequency, 14.14, 1.794, 0.08)

                cursor.execute("""
                    INSERT INTO wave_log (
                        uid, device_id, start_time, end_time, duration,
                        trigger_time, trigger_type, sample_rate, frequency,
                        rms_van, rms_vbn, rms_vcn, rms_ia, rms_ib, rms_ic,
                        samples_van, samples_vbn, samples_vcn, samples_ia, samples_ib, samples_ic
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    uid, device_id,
                    start_time.strftime("%Y-%m-%d %H:%M:%S"),
                    end_time.strftime("%Y-%m-%d %H:%M:%S"),
                    round(duration_ms, 2),
                    trigger_time.strftime("%Y-%m-%d %H:%M:%S"),
                    trigger_type, sample_rate, frequency,
                    calculate_rms(van), calculate_rms(vbn), calculate_rms(vcn),
                    calculate_rms(ia), calculate_rms(ib), calculate_rms(ic),
                    json.dumps([round(x, 6) for x in van]),
                    json.dumps([round(x, 6) for x in vbn]),
                    json.dumps([round(x, 6) for x in vcn]),
                    json.dumps([round(x, 6) for x in ia]),
                    json.dumps([round(x, 6) for x in ib]),
                    json.dumps([round(x, 6) for x in ic])
                ))
                wave_count += 1

            # generate 0-2 PQ events per device per day
            num_pq = random.randint(0, 2)
            for _ in range(num_pq):
                hour       = random.randint(0, 23)
                minute     = random.randint(0, 59)
                start_time = current_date.replace(hour=hour, minute=minute)
                duration_ms = random.uniform(100, 5000)
                ex_type    = random.choice(exception_types)
                threshold  = random.choice([0.9, 0.85, 1.1, 1.15])

                if ex_type in ["sag", "undervoltage", "interruption"]:
                    ex_percent = round(random.uniform(5, 40), 2)
                else:
                    ex_percent = round(random.uniform(5, 20), 2)

                cursor.execute("""
                    INSERT INTO pq_log (
                        uid, device_id, start_time, duration,
                        exception_type, exception_percent, pq_threshold
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (
                    uid, device_id,
                    start_time.strftime("%Y-%m-%d %H:%M:%S"),
                    round(duration_ms, 2),
                    ex_type, ex_percent, threshold
                ))
                pq_count += 1

conn.commit()
conn.close()

print(f"Done! Inserted {wave_count:,} waveform events and {pq_count:,} PQ events.")