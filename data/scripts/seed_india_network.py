import math
import sqlite3
from pathlib import Path

DB_PATH = Path("data/smart_split.db")

INDIA_NODES = [
    ("PL-DEL", "Delhi", "Delhi", "metro", "Full", 28.6139, 77.2090, "NDLS", "DEL", "DEL-ISBT", True),
    ("PL-BOM", "Mumbai", "Maharashtra", "metro", "Full", 19.0760, 72.8777, "CSMT", "BOM", "BOM-MMCT", True),
    ("PL-BLR", "Bengaluru", "Karnataka", "metro", "Full", 12.9716, 77.5946, "SBC", "BLR", "BLR-MAJ", True),
    ("PL-MAA", "Chennai", "Tamil Nadu", "metro", "Full", 13.0827, 80.2707, "MAS", "MAA", "MAA-CMBT", True),
    ("PL-HYD", "Hyderabad", "Telangana", "metro", "Full", 17.3850, 78.4867, "HYB", "HYD", "HYD-MGBS", True),
    ("PL-CCU", "Kolkata", "West Bengal", "metro", "Full", 22.5726, 88.3639, "HWH", "CCU", "CCU-ESPL", True),
    ("PL-PNQ", "Pune", "Maharashtra", "metro", "Full", 18.5204, 73.8567, "PUNE", "PNQ", "PNQ-SWG", True),
    ("PL-AMD", "Ahmedabad", "Gujarat", "metro", "Full", 23.0225, 72.5714, "ADI", "AMD", "AMD-GITA", True),
    ("PL-JAI", "Jaipur", "Rajasthan", "city", "Full", 26.9124, 75.7873, "JP", "JAI", "JAI-SINDHI", True),
    ("PL-LKO", "Lucknow", "Uttar Pradesh", "city", "Full", 26.8467, 80.9462, "LKO", "LKO", "LKO-ALAM", True),
    ("PL-BPL", "Bhopal", "Madhya Pradesh", "city", "Full", 23.2599, 77.4126, "BPL", "BHO", "BPL-ISBT", True),
    ("PL-IDR", "Indore", "Madhya Pradesh", "city", "Full", 22.7196, 75.8577, "INDB", "IDR", "IDR-AICTSL", True),
    ("PL-NGP", "Nagpur", "Maharashtra", "city", "Full", 21.1458, 79.0882, "NGP", "NAG", "NGP-GANESH", True),
    ("PL-PAT", "Patna", "Bihar", "city", "Full", 25.5941, 85.1376, "PNBE", "PAT", "PAT-MITHA", True),
    ("PL-VGLJ", "Jhansi", "Uttar Pradesh", "city", "Full", 25.4484, 78.5685, "VGLJ", None, "JHS-BS", True),
    ("PL-GWL", "Gwalior", "Madhya Pradesh", "city", "Full", 26.2183, 78.1828, "GWL", "GWL", "GWL-ISBT", False),
    ("PL-JBP", "Jabalpur", "Madhya Pradesh", "city", "Full", 23.1815, 79.9864, "JBP", "JLR", "JBP-ISBT", False),
    ("PL-UJN", "Ujjain", "Madhya Pradesh", "city", "Full", 23.1765, 75.7885, "UJN", None, "UJN-NANAK", False),
    ("PL-RPR", "Raipur", "Chhattisgarh", "city", "Full", 21.2514, 81.6296, "R", "RPR", "RPR-ISBT", True),
    ("PL-BBI", "Bhubaneswar", "Odisha", "city", "Full", 20.2961, 85.8245, "BBS", "BBI", "BBI-BARM", True),
    ("PL-VTZ", "Visakhapatnam", "Andhra Pradesh", "city", "Full", 17.6868, 83.2185, "VSKP", "VTZ", "VTZ-RTC", False),
    ("PL-VJA", "Vijayawada", "Andhra Pradesh", "city", "Full", 16.5062, 80.6480, "BZA", "VGA", "BZA-PNBS", True),
    ("PL-CJB", "Coimbatore", "Tamil Nadu", "city", "Full", 11.0168, 76.9558, "CBE", "CJB", "CBE-GANDHI", False),
    ("PL-IXM", "Madurai", "Tamil Nadu", "city", "Full", 9.9252, 78.1198, "MDU", "IXM", "MDU-MATTU", False),
    ("PL-COK", "Kochi", "Kerala", "city", "Full", 9.9312, 76.2673, "ERS", "COK", "COK-VYT", True),
    ("PL-TRV", "Thiruvananthapuram", "Kerala", "city", "Full", 8.5241, 76.9366, "TVC", "TRV", "TRV-THAMP", False),
    ("PL-IXE", "Mangaluru", "Karnataka", "city", "Full", 12.9141, 74.8560, "MAJN", "IXE", "IXE-KSRTC", False),
    ("PL-MYS", "Mysuru", "Karnataka", "city", "Full", 12.2958, 76.6394, "MYS", "MYQ", "MYS-SUB", False),
    ("PL-GOI", "Goa", "Goa", "city", "Full", 15.2993, 74.1240, "MAO", "GOI", "GOI-PANAJI", False),
    ("PL-STV", "Surat", "Gujarat", "city", "Full", 21.1702, 72.8311, "ST", "STV", "STV-GSRTC", False),
    ("PL-BDQ", "Vadodara", "Gujarat", "city", "Full", 22.3072, 73.1812, "BRC", "BDQ", "BRC-CENTRAL", False),
    ("PL-RAJ", "Rajkot", "Gujarat", "city", "Full", 22.3039, 70.8022, "RJT", "RAJ", "RJT-GSRTC", False),
    ("PL-UDR", "Udaipur", "Rajasthan", "city", "Full", 24.5854, 73.7125, "UDZ", "UDR", "UDR-UDAIPOLE", False),
    ("PL-JDH", "Jodhpur", "Rajasthan", "city", "Full", 26.2389, 73.0243, "JU", "JDH", "JDH-RAIKA", False),
    ("PL-KOTA", "Kota", "Rajasthan", "city", "Full", 25.2138, 75.8648, "KOTA", None, "KOTA-NAYAPURA", False),
    ("PL-AGC", "Agra", "Uttar Pradesh", "city", "Full", 27.1767, 78.0081, "AGC", "AGR", "AGC-IDGAH", False),
    ("PL-CNB", "Kanpur", "Uttar Pradesh", "city", "Full", 26.4499, 80.3319, "CNB", "KNU", "CNB-JHAKAR", True),
    ("PL-PRYJ", "Prayagraj", "Uttar Pradesh", "city", "Full", 25.4358, 81.8463, "PRYJ", "IXD", "PRYJ-CIVIL", False),
    ("PL-VNS", "Varanasi", "Uttar Pradesh", "city", "Full", 25.3176, 82.9739, "BSB", "VNS", "BSB-CANT", True),
    ("PL-GKP", "Gorakhpur", "Uttar Pradesh", "city", "Full", 26.7606, 83.3732, "GKP", "GOP", "GKP-KACHEHRI", False),
    ("PL-IXC", "Chandigarh", "Chandigarh", "city", "Full", 30.7333, 76.7794, "CDG", "IXC", "CDG-ISBT43", True),
    ("PL-ATQ", "Amritsar", "Punjab", "city", "Full", 31.6340, 74.8723, "ASR", "ATQ", "ASR-ISBT", False),
    ("PL-LDH", "Ludhiana", "Punjab", "city", "Full", 30.9010, 75.8573, "LDH", "LUH", "LDH-ISBT", False),
    ("PL-DED", "Dehradun", "Uttarakhand", "city", "Full", 30.3165, 78.0322, "DDN", "DED", "DDN-ISBT", False),
    ("PL-IXJ", "Jammu", "Jammu & Kashmir", "city", "Full", 32.7266, 74.8570, "JAT", "IXJ", "JAT-BCROAD", False),
    ("PL-SXR", "Srinagar", "Jammu & Kashmir", "city", "Full", 34.0837, 74.7973, None, "SXR", "SXR-TRC", False),
    ("PL-IXR", "Ranchi", "Jharkhand", "city", "Full", 23.3441, 85.3096, "RNC", "IXR", "RNC-KHADG", False),
    ("PL-IXW", "Jamshedpur", "Jharkhand", "city", "Full", 22.8046, 86.2029, "TATA", "IXW", "TATA-MANGO", False),
    ("PL-GAU", "Guwahati", "Assam", "city", "Full", 26.1445, 91.7362, "GHY", "GAU", "GHY-PALTAN", True),
    ("PL-IXB", "Siliguri", "West Bengal", "city", "Full", 26.7271, 88.3953, "NJP", "IXB", "NJP-TENZING", False),
    ("PL-IXA", "Agartala", "Tripura", "city", "Full", 23.8315, 91.2868, "AGTL", "IXA", "AGTL-NAGER", False),
    ("PL-IMF", "Imphal", "Manipur", "city", "Full", 24.8170, 93.9368, None, "IMF", "IMF-ISBT", False),
    ("PL-ISK", "Nashik", "Maharashtra", "city", "Full", 19.9975, 73.7898, "NK", "ISK", "NK-CBS", False),
    ("PL-IXU", "Aurangabad", "Maharashtra", "city", "Full", 19.8762, 75.3433, "AWB", "IXU", "AWB-CIDCO", False),
    ("PL-KLH", "Kolhapur", "Maharashtra", "city", "Full", 16.7050, 74.2433, "KOP", "KLH", "KOP-CBS", False),
    ("PL-HBX", "Hubballi", "Karnataka", "city", "Full", 15.3647, 75.1240, "UBL", "HBX", "UBL-NWKRTC", False),
    ("PL-TRZ", "Tiruchirappalli", "Tamil Nadu", "city", "Full", 10.7905, 78.7047, "TPJ", "TRZ", "TPJ-CENTRAL", False),
    ("PL-GAY", "Gaya", "Bihar", "city", "Full", 24.7914, 85.0002, "GAYA", "GAY", "GAYA-GANDHI", False),
    ("PL-DNR", "Dhanbad", "Jharkhand", "city", "Full", 23.7957, 86.4304, "DHN", None, "DHN-BARTAND", False),
    ("PL-BSP", "Bilaspur", "Chhattisgarh", "city", "Full", 22.0797, 82.1409, "BSP", "PAB", "BSP-HITECH", False),
]


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def fmt_ist(start_mins: int, duration_mins: int):
    dep_h, dep_m = divmod(start_mins % 1440, 60)
    total_arr = (start_mins % 1440) + duration_mins
    day_offset, rem = divmod(total_arr, 1440)
    arr_h, arr_m = divmod(rem, 60)
    return f"{dep_h:02d}:{dep_m:02d}", f"{arr_h:02d}:{arr_m:02d}", day_offset


def seed_network() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        places_rows = []
        stops_rows = []
        for pid, name, state, ptype, cov, lat, lon, tr, ap, bs, _ in INDIA_NODES:
            places_rows.append((pid, name, state, ptype, cov, lat, lon))
            if tr:
                stops_rows.append((tr, pid, name, f"{name} Railway Station ({tr})", "rail", lat, lon))
            if ap:
                stops_rows.append((ap, pid, name, f"{name} Airport ({ap})", "air", lat + 0.03, lon + 0.03))
            if bs:
                stops_rows.append((bs, pid, name, f"{name} Bus Terminal ({bs})", "bus", lat - 0.02, lon - 0.02))

        conn.executemany(
            "INSERT OR REPLACE INTO places (place_id, name, state, place_type, coverage, lat, lon) VALUES (?, ?, ?, ?, ?, ?, ?)",
            places_rows,
        )
        conn.executemany(
            "INSERT OR REPLACE INTO stops (stop_code, place_id, city, stop_name, mode, lat, lon) VALUES (?, ?, ?, ?, ?, ?, ?)",
            stops_rows,
        )

        schedules = []
        hubs = [n for n in INDIA_NODES if n[10]]

        for i, a in enumerate(hubs):
            for j, b in enumerate(hubs):
                if i == j or {a[0], b[0]} == {'PL-BPL', 'PL-MAA'}:
                    continue
                dist = haversine_km(a[5], a[6], b[5], b[6])
                if a[8] and b[8] and dist >= 280:
                    f_dur = max(55, int(dist / 11.5) + 35)
                    f_fare = int(round((2200 + dist * 2.65) / 10.0) * 10)
                    dep_str, arr_str, d_off = fmt_ist(480 + ((i * 53 + j * 37) % 720), f_dur)
                    schedules.append((
                        f"FL-NET-{a[8]}-{b[8]}", "flight", "IndiGo", None,
                        f"6E-{1000 + (i * 31 + j * 17) % 8900}", a[8], b[8],
                        dep_str, arr_str, d_off, f_dur, f_fare,
                        "ECONOMY", "General", "CNF", "live", "https://www.goindigo.in/",
                    ))
                if a[7] and b[7] and dist <= 2400:
                    t_dur = max(120, int((dist * 1.22) / 1.05))
                    t_fare = int(round((320 + dist * 0.88) / 10.0) * 10)
                    dep_str, arr_str, d_off = fmt_ist(390 + ((i * 71 + j * 43) % 900), t_dur)
                    schedules.append((
                        f"TR-NET-{a[7]}-{b[7]}", "train", "IRCTC", None,
                        f"{12000 + (i * 47 + j * 29) % 7900} Superfast Exp", a[7], b[7],
                        dep_str, arr_str, d_off, t_dur, t_fare,
                        "3A", "General", "CNF", "scheduled", "https://www.irctc.co.in/",
                    ))
                if a[9] and b[9] and dist <= 950:
                    b_dur = max(150, int((dist * 1.28) / 0.85))
                    b_fare = int(round((280 + dist * 1.35) / 10.0) * 10)
                    dep_str, arr_str, d_off = fmt_ist(1110 + ((i * 29 + j * 19) % 240), b_dur)
                    schedules.append((
                        f"BUS-NET-{a[9]}-{b[9]}", "bus", "InterCity SmartBus", "Private AC",
                        f"IC-{100 + (i * 13 + j * 7) % 890} Volvo AC", a[9], b[9],
                        dep_str, arr_str, d_off, b_dur, b_fare,
                        "AC_SLEEPER", None, "AVL-12", "estimated", "https://www.redbus.in/",
                    ))

        for idx, city in enumerate(INDIA_NODES):
            if city[10]:
                continue
            nearest_hubs = sorted(hubs, key=lambda h: haversine_km(city[5], city[6], h[5], h[6]))[:4]
            for h_idx, hub in enumerate(nearest_hubs):
                dist = haversine_km(city[5], city[6], hub[5], hub[6])
                for src_node, dst_node, dir_tag in ((city, hub, "OUT"), (hub, city, "IN")):
                    if src_node[7] and dst_node[7]:
                        t_dur = max(90, int((dist * 1.22) / 1.0))
                        t_fare = int(round((240 + dist * 0.82) / 10.0) * 10)
                        dep_str, arr_str, d_off = fmt_ist(420 + ((idx * 41 + h_idx * 95) % 840), t_dur)
                        schedules.append((
                            f"TR-REG-{src_node[7]}-{dst_node[7]}-{dir_tag}", "train", "IRCTC", None,
                            f"{11000 + (idx * 37 + h_idx * 19) % 8900} Intercity Exp", src_node[7], dst_node[7],
                            dep_str, arr_str, d_off, t_dur, t_fare,
                            "3A", "General", "CNF", "scheduled", "https://www.irctc.co.in/",
                        ))
                    if src_node[9] and dst_node[9] and dist <= 850:
                        b_dur = max(110, int((dist * 1.28) / 0.82))
                        b_fare = int(round((220 + dist * 1.25) / 10.0) * 10)
                        dep_str, arr_str, d_off = fmt_ist(540 + ((idx * 59 + h_idx * 110) % 840), b_dur)
                        schedules.append((
                            f"BUS-REG-{src_node[9]}-{dst_node[9]}-{dir_tag}", "bus", "State / Private Volvo", "Private AC",
                            f"VB-{200 + (idx * 17 + h_idx * 11) % 790} AC Sleeper", src_node[9], dst_node[9],
                            dep_str, arr_str, d_off, b_dur, b_fare,
                            "AC_SLEEPER", None, "AVL-16", "estimated", "https://www.redbus.in/",
                        ))
                    if src_node[8] and dst_node[8] and dist >= 250:
                        f_dur = max(55, int(dist / 11.5) + 35)
                        f_fare = int(round((2350 + dist * 2.75) / 10.0) * 10)
                        dep_str, arr_str, d_off = fmt_ist(600 + ((idx * 67 + h_idx * 130) % 660), f_dur)
                        schedules.append((
                            f"FL-REG-{src_node[8]}-{dst_node[8]}-{dir_tag}", "flight", "IndiGo", None,
                            f"6E-{3000 + (idx * 23 + h_idx * 13) % 6900}", src_node[8], dst_node[8],
                            dep_str, arr_str, d_off, f_dur, f_fare,
                            "ECONOMY", "General", "CNF", "live", "https://www.goindigo.in/",
                        ))

        conn.executemany(
            """
            INSERT OR IGNORE INTO schedules (
                trip_id, mode, operator, bus_operator_type, service_number,
                origin_code, dest_code, dep_time_ist, arr_time_ist, day_offset,
                duration_mins, base_fare_inr, travel_class, quota, seat_status,
                freshness, booking_url
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            schedules,
        )
        conn.commit()
        p_cnt = conn.execute("SELECT COUNT(*) FROM places").fetchone()[0]
        s_cnt = conn.execute("SELECT COUNT(*) FROM stops").fetchone()[0]
        sch_cnt = conn.execute("SELECT COUNT(*) FROM schedules").fetchone()[0]
        print(f"India network seeded: {p_cnt} cities/places, {s_cnt} stops, {sch_cnt} schedules.")


if __name__ == "__main__":
    seed_network()