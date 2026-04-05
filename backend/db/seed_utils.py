users = [
    { 'uid': '05221985-5e17-4d1b-aaa5-ef9e5e5a366a', 'username': 'pete',      'email': 'pete@energy.com',      'password': '123', 'role': 'admin' },
    { 'uid': '10121988-d6fb-4a38-ae0d-dc4260e7475a', 'username': 'tania',     'email': 'tania@energy.com',     'password': '123', 'role': 'customer' },
    { 'uid': '07122018-628b-40e7-96cb-7c476851b0df', 'username': 'sophia',    'email': 'sophia@energy.com',    'password': '123', 'role': 'customer' },
    { 'uid': '06202023-abe4-49a0-b68c-778863e95774', 'username': 'gabriella', 'email': 'gabriella@energy.com', 'password': '123', 'role': 'customer' },
]

device_ids = {
    "05221985-5e17-4d1b-aaa5-ef9e5e5a366a": 
    [
        "b9cb85ef-7837-405a-9238-d09d4b40d52a",
        "6e395331-9e73-4df7-a279-062d8a5a60ab",
        "b44e5469-9dbe-47f0-9cb8-1e70c8af4c20",
        "ecb1e3ec-fcf5-400d-b923-5551441a2439",
        "ebd9c887-c458-4fd1-9a50-3c4befb63451",
        "f4fbc8f1-e2ad-4362-9d54-60cc760f059c",
        "23366d2d-61d6-4c75-9f09-eca092ff75b6",
    ], 
    "10121988-d6fb-4a38-ae0d-dc4260e7475a": 
    [
        "391f48d3-cd1a-4312-9364-b0739835d6fb",
        "3e451fdb-8228-46b4-8257-92ce0a9c8b2c",
        "60b6ee71-e1c7-4a92-ae0c-bd74ebaec0c2",
        "a01279bf-271d-47f8-acc4-fd38cb013a75",
    ], 
    "07122018-628b-40e7-96cb-7c476851b0df": 
    [
        "3f7c2549-b7a6-4318-b107-c1900cba938e",
        "c63b43fc-7b08-43b4-a83a-2433a8d39e9c",
        "9fe7cf44-aa55-47d8-a069-222af4250f8d",
    ],
    "06202023-abe4-49a0-b68c-778863e95774":
    [
        "2a1c2522-72a8-44e9-a2dd-2364e5992edb",
        "549122c6-4429-4cbb-ba80-f6b5424dbd5b",
    ]}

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

def format_eta(seconds):
    if seconds < 0:
        seconds = 0
    total = int(seconds)
    minutes, secs = divmod(total, 60)
    hours, minutes = divmod(minutes, 60)
    if hours > 0:
        return f"{hours}h{minutes:02d}m"
    if minutes > 0:
        return f"{minutes}m{secs:02d}s"
    return f"{secs}s"