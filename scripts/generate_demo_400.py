"""Deterministic generator for demo_400.json matching contract.json."""

from __future__ import annotations

import json
import random
from pathlib import Path

SEED = 20261217

SURNAMES = [
    "Sharma", "Verma", "Kapoor", "Malhotra", "Mehta", "Gupta", "Agarwal",
    "Joshi", "Nair", "Iyer", "Rao", "Patel", "Desai", "Kulkarni", "Bhatia",
    "Khanna", "Chopra", "Bansal", "Mittal", "Sinha", "Mishra", "Tiwari",
    "Pandey", "Saxena", "Chauhan", "Rathore", "Sethi", "Ahluwalia", "Gill",
    "Menon", "Reddy", "Kaur", "Bose", "Sen", "Dutta", "Mukherjee", "Chatterjee",
    "Trivedi", "Jain", "Singhal", "Goel", "Tandon", "Bajaj", "Arora", "Sood",
]

FIRST_NAMES_ELDER_M = [
    "Dada Harbans", "Nana Omprakash", "Tauji Satpal", "Dada Ramnath",
    "Nana Jagdish", "Tauji Brijmohan", "Mamaji Devendra", "Dada Kailash",
    "Nana Virendra", "Tauji Mahendra", "Fufaji Rajendra", "Dada Bhagwan",
]

FIRST_NAMES_ELDER_F = [
    "Dadi Kamla", "Nani Shanti", "Taiji Savitri", "Dadi Pushpa",
    "Nani Kaushalya", "Taiji Bimla", "Bua Saroj", "Dadi Shakuntala",
    "Nani Urmila", "Taiji Geeta", "Mausi Sudha", "Dadi Kanta",
]

FIRST_NAMES_ADULT = [
    "Aarav", "Vikram", "Rohan", "Siddharth", "Karan", "Nikhil", "Ankur",
    "Gaurav", "Prashant", "Manish", "Deepak", "Sandeep", "Rajeev", "Amit",
    "Vivek", "Harsh", "Varun", "Tarun", "Ashish", "Pankaj", "Nitin", "Sumit",
    "Priya", "Ananya", "Neha", "Pooja", "Ritika", "Shreya", "Kavita", "Meera",
    "Sunita", "Rekha", "Nandini", "Divya", "Swati", "Pallavi", "Rashmi",
    "Bhavna", "Kiran", "Sonal", "Aarti", "Garima", "Madhuri", "Seema",
    "Anjali", "Ritu", "Shalini", "Monika", "Preeti", "Vandana", "Sapna",
]

FIRST_NAMES_YOUNG = [
    "Kabir", "Ishaan", "Aditya", "Arjun", "Reyansh", "Vihaan", "Dhruv",
    "Aryan", "Rishabh", "Pranav", "Yash", "Dev", "Kunal", "Sahil", "Tanmay",
    "Diya", "Aanya", "Tara", "Mehek", "Saanvi", "Anika", "Ira", "Navya",
    "Rhea", "Kiara", "Zoya", "Niharika", "Muskan", "Khushi", "Simran",
]

FIRST_NAMES_CHILD = [
    "Aarush", "Vivaan", "Atharv", "Kian", "Myra", "Pari", "Anvi", "Advait",
    "Ruhi", "Mishka", "Shaurya", "Aadhya",
]

DIETARY_CHOICES = ["veg", "veg", "veg", "jain", "non_veg", "non_veg", "vegan"]


def build_tables() -> list[dict]:
    """Create 45 tables (450 seats) across warm, moderate, and draughty winter zones."""
    tables: list[dict] = []

    for idx in range(1, 46):
        table_id = f"T{idx:02d}"
        if idx <= 10:
            zone = "indoor_core"
            warmth_tier = "warm"
            warmth_score = 10 if idx <= 6 else 9
            near_stage = idx <= 6
            wheelchair_accessible = idx <= 8
            max_wheelchairs = 2 if wheelchair_accessible else 0
            col = (idx - 1) % 5
            row = (idx - 1) // 5
            x = 220 + col * 140
            y = 140 + row * 120
            label = f"Grand Hall Core {idx}"
        elif idx <= 18:
            zone = "heater_patio"
            warmth_tier = "warm"
            warmth_score = 8
            near_stage = False
            wheelchair_accessible = idx <= 12
            max_wheelchairs = 2 if wheelchair_accessible else 0
            pos = idx - 11
            col = pos % 4
            row = pos // 4
            x = 260 + col * 160
            y = 380 + row * 110
            label = f"Heater Canopy {pos + 1}"
        elif idx <= 35:
            zone = "tent_center"
            warmth_tier = "moderate"
            warmth_score = 7 if idx <= 26 else 5
            near_stage = False
            wheelchair_accessible = idx <= 22
            max_wheelchairs = 2 if wheelchair_accessible else 0
            pos = idx - 19
            col = pos % 6
            row = pos // 6
            x = 150 + col * 140
            y = 590 + row * 95
            label = f"Shamiyana Center {pos + 1}"
        elif idx <= 40:
            zone = "entrance_draught"
            warmth_tier = "draughty"
            warmth_score = 3 if idx <= 38 else 2
            near_stage = False
            wheelchair_accessible = False
            max_wheelchairs = 0
            pos = idx - 36
            x = 80 + pos * 190
            y = 885
            label = f"Main Gate Breeze {pos + 1}"
        else:
            zone = "window_draught"
            warmth_tier = "draughty"
            warmth_score = 2 if idx <= 43 else 1
            near_stage = False
            wheelchair_accessible = False
            max_wheelchairs = 0
            pos = idx - 41
            x = 920 if pos < 3 else 75
            y = 180 + (pos % 3) * 190
            label = f"Lawn Window Edge {pos + 1}"

        tables.append(
            {
                "table_id": table_id,
                "label": label,
                "zone": zone,
                "capacity": 10,
                "warmth_tier": warmth_tier,
                "warmth_score": warmth_score,
                "wheelchair_accessible": wheelchair_accessible,
                "max_wheelchairs": max_wheelchairs,
                "near_stage": near_stage,
                "x": x,
                "y": y,
            }
        )

    return tables


def make_unique_name(rng: random.Random, pool: list[str], surname: str, used: set[str]) -> str:
    """Pick a unique full name for a guest."""
    for _ in range(100):
        candidate = f"{rng.choice(pool)} {surname}"
        if candidate not in used:
            used.add(candidate)
            return candidate
    for suffix in "ABCDEFGHJKLMNPQRSTUVWXYZ":
        candidate = f"{rng.choice(pool)} {suffix}. {surname}"
        if candidate not in used:
            used.add(candidate)
            return candidate
    raise RuntimeError("Exhausted unique names")


def build_dataset() -> dict:
    rng = random.Random(SEED)
    used_names: set[str] = set()
    tables = build_tables()

    # Partition 400 guests into realistic family/friend group sizes (sum == 400).
    # Keep every group <= 7 so any keep-together group fits comfortably in a 10-seat table.
    group_sizes: list[int] = [6, 5, 6, 5, 4, 4]  # first 6 key showcase groups = 30 guests
    while sum(group_sizes) < 400:
        remaining = 400 - sum(group_sizes)
        if remaining <= 7:
            group_sizes.append(remaining)
            break
        size = rng.choice([3, 4, 4, 5, 5, 6, 2, 7])
        if remaining - size == 1:
            size -= 1
        group_sizes.append(size)

    assert sum(group_sizes) == 400
    assert all(2 <= s <= 7 for s in group_sizes)

    guests: list[dict] = []
    keep_together_groups: list[dict] = []

    guest_counter = 1

    # Showcase Group 1: Bride's Grandparents & Parents (FAM_001, 6 guests)
    showcase_1 = [
        ("Dada Harbans Sharma", "bride", "elder", "grandparent", True, True, True, "veg"),
        ("Dadi Kamla Sharma", "bride", "elder", "grandparent", False, True, True, "veg"),
        ("Rajesh Sharma", "bride", "adult", "parent", False, False, True, "veg"),
        ("Sunita Sharma", "bride", "adult", "parent", False, False, True, "veg"),
        ("Riya Sharma", "bride", "young_adult", "relative", False, False, True, "veg"),
        ("Aarav Sharma", "bride", "child", "relative", False, True, True, "veg"),
    ]
    # Showcase Group 2: Groom's Grandparents & Parents (FAM_002, 5 guests)
    showcase_2 = [
        ("Nana Omprakash Kapoor", "groom", "elder", "grandparent", False, True, True, "jain"),
        ("Nani Shanti Kapoor", "groom", "elder", "grandparent", True, True, True, "jain"),
        ("Vikram Kapoor", "groom", "adult", "parent", False, False, True, "veg"),
        ("Meera Kapoor", "groom", "adult", "parent", False, False, True, "veg"),
        ("Kabir Kapoor", "groom", "young_adult", "relative", False, False, True, "veg"),
    ]
    # Showcase Group 3: Uncle Ramesh's Family (FAM_003, 6 guests) -> feud with Uncle Suresh!
    showcase_3 = [
        ("Chacha Ramesh Sharma", "bride", "adult", "relative", False, False, True, "non_veg"),
        ("Chachi Kavita Sharma", "bride", "adult", "relative", False, False, True, "veg"),
        ("Rohan Sharma", "bride", "young_adult", "relative", False, False, False, "non_veg"),
        ("Ananya Sharma", "bride", "young_adult", "relative", False, False, True, "veg"),
        ("Tauji Brijmohan Sharma", "bride", "elder", "grandparent", False, True, True, "veg"),
        ("Pari Sharma", "bride", "child", "relative", False, True, True, "veg"),
    ]
    # Showcase Group 4: Uncle Suresh's Family (FAM_004, 5 guests) -> feud with Uncle Ramesh!
    showcase_4 = [
        ("Tauji Suresh Verma", "bride", "adult", "relative", False, False, True, "non_veg"),
        ("Taiji Savitri Verma", "bride", "elder", "relative", True, True, True, "veg"),
        ("Siddharth Verma", "bride", "young_adult", "relative", False, False, False, "non_veg"),
        ("Divya Verma", "bride", "young_adult", "relative", False, False, True, "veg"),
        ("Myra Verma", "bride", "child", "relative", False, True, True, "veg"),
    ]
    # Showcase Group 5: VIP / Mutual Mentor Family (FAM_005, 4 guests)
    showcase_5 = [
        ("Dr. Arvind Malhotra", "mutual", "elder", "vip", True, True, True, "veg"),
        ("Dr. Nandini Malhotra", "mutual", "elder", "vip", False, True, True, "veg"),
        ("Karan Malhotra", "mutual", "adult", "vip", False, False, True, "non_veg"),
        ("Shreya Malhotra", "mutual", "adult", "vip", False, False, True, "veg"),
    ]
    # Showcase Group 6: Groom's College Squad (FAM_006, 4 guests)
    showcase_6 = [
        ("Nikhil Joshi", "groom", "young_adult", "friend", False, False, False, "non_veg"),
        ("Tarun Nair", "groom", "young_adult", "friend", False, False, True, "non_veg"),
        ("Pooja Iyer", "groom", "young_adult", "friend", False, False, True, "veg"),
        ("Sahil Patel", "groom", "young_adult", "friend", False, False, False, "vegan"),
    ]

    showcase_batches = [
        ("FAM_001", "Sharma Immediate Family (Bride)", showcase_1, "hard"),
        ("FAM_002", "Kapoor Immediate Family (Groom)", showcase_2, "hard"),
        ("FAM_003", "Chacha Ramesh Sharma Family", showcase_3, "hard"),
        ("FAM_004", "Tauji Suresh Verma Family", showcase_4, "hard"),
        ("FAM_005", "Malhotra VIP Family", showcase_5, "hard"),
        ("FAM_006", "Groom College Friends", showcase_6, "soft"),
    ]

    for fam_id, fam_label, members, priority in showcase_batches:
        gids: list[str] = []
        for name, side, age_group, role, wc, no_draught, pref_warm, diet in members:
            used_names.add(name)
            gid = f"G{guest_counter:03d}"
            guest_counter += 1
            gids.append(gid)
            guests.append(
                {
                    "guest_id": gid,
                    "name": name,
                    "family_id": fam_id,
                    "family_name": fam_label,
                    "side": side,
                    "age_group": age_group,
                    "role": role,
                    "rsvp_status": "confirmed",
                    "requires_wheelchair": wc,
                    "avoid_draught": no_draught,
                    "prefers_warm_table": pref_warm,
                    "dietary": diet,
                }
            )
        keep_together_groups.append(
            {
                "group_id": f"KTG_{fam_id}",
                "label": fam_label,
                "guest_ids": gids,
                "priority": priority,
            }
        )

    # Track global counts so constraints stay realistic & guaranteed feasible
    wheelchair_total = sum(1 for g in guests if g["requires_wheelchair"])
    wheelchair_target = 14  # 14 wheelchair guests total across 28 available slots

    for fam_idx, size in enumerate(group_sizes[6:], start=7):
        fam_id = f"FAM_{fam_idx:03d}"
        surname = SURNAMES[(fam_idx - 7) % len(SURNAMES)]
        side = rng.choices(["bride", "groom", "mutual"], weights=[45, 45, 10])[0]
        is_friend_or_colleague = (fam_idx % 5 == 0)
        fam_label = (
            f"{surname} & Friends ({side.title()})"
            if is_friend_or_colleague
            else f"{surname} Family ({side.title()})"
        )

        gids: list[str] = []
        fam_has_wc = False
        # Include an elder in ~35% of family groups so avoid_draught lands around 55-60
        include_elder = (not is_friend_or_colleague) and (rng.random() < 0.35)

        for member_idx in range(size):
            gid = f"G{guest_counter:03d}"
            guest_counter += 1
            gids.append(gid)

            if include_elder and member_idx == 0:
                age_group = "elder"
                role = rng.choice(["grandparent", "relative"])
                pool = FIRST_NAMES_ELDER_M if rng.random() < 0.5 else FIRST_NAMES_ELDER_F
                avoid_draught = True
                prefers_warm = True
                requires_wc = False
                if not fam_has_wc and wheelchair_total < wheelchair_target and rng.random() < 0.35:
                    requires_wc = True
                    fam_has_wc = True
                    wheelchair_total += 1
            elif (not is_friend_or_colleague) and member_idx == size - 1 and size >= 5 and rng.random() < 0.35:
                age_group = "child"
                role = "relative"
                pool = FIRST_NAMES_CHILD
                avoid_draught = True
                prefers_warm = True
                requires_wc = False
            elif is_friend_or_colleague:
                age_group = rng.choice(["young_adult", "adult"])
                role = rng.choice(["friend", "colleague"])
                pool = FIRST_NAMES_YOUNG if age_group == "young_adult" else FIRST_NAMES_ADULT
                avoid_draught = False
                # Create strong contention for warm tables (~65% want warm tables)
                prefers_warm = rng.random() < 0.55
                requires_wc = False
            else:
                age_group = rng.choices(["adult", "young_adult"], weights=[70, 30])[0]
                role = "vip" if (fam_idx % 14 == 0 and member_idx == 0) else "relative"
                pool = FIRST_NAMES_ADULT if age_group == "adult" else FIRST_NAMES_YOUNG
                avoid_draught = False
                prefers_warm = True if role == "vip" else (rng.random() < 0.68)
                requires_wc = False
                if not fam_has_wc and wheelchair_total < wheelchair_target and fam_idx > 65 and member_idx == 0:
                    requires_wc = True
                    fam_has_wc = True
                    wheelchair_total += 1

            name = make_unique_name(rng, pool, surname, used_names)
            guests.append(
                {
                    "guest_id": gid,
                    "name": name,
                    "family_id": fam_id,
                    "family_name": fam_label,
                    "side": side,
                    "age_group": age_group,
                    "role": role,
                    "rsvp_status": "confirmed",
                    "requires_wheelchair": requires_wc,
                    "avoid_draught": avoid_draught,
                    "prefers_warm_table": prefers_warm,
                    "dietary": rng.choice(DIETARY_CHOICES),
                }
            )

        keep_together_groups.append(
            {
                "group_id": f"KTG_{fam_id}",
                "label": fam_label,
                "guest_ids": gids,
                "priority": "soft" if is_friend_or_colleague else "hard",
            }
        )

    assert len(guests) == 400

    # Build keep-apart pairs across DIFFERENT families
    keep_apart_pairs = [
        {
            "rule_id": "KAP_001",
            "guest_a": guests[11]["guest_id"],  # Chacha Ramesh Sharma
            "guest_b": guests[17]["guest_id"],  # Tauji Suresh Verma
            "reason": "Those two uncles — keep at separate tables due to old family rivalry.",
            "priority": "hard",
        },
        {
            "rule_id": "KAP_002",
            "guest_a": guests[26]["guest_id"],  # Nikhil Joshi (Groom college friend)
            "guest_b": guests[4]["guest_id"],   # Riya Sharma (Bride cousin)
            "reason": "Ex-colleagues who prefer separate tables.",
            "priority": "hard",
        },
        {
            "rule_id": "KAP_003",
            "guest_a": guests[22]["guest_id"],  # Dr. Arvind Malhotra
            "guest_b": guests[35]["guest_id"],
            "reason": "Competing business partners — keep apart.",
            "priority": "hard",
        },
        {
            "rule_id": "KAP_004",
            "guest_a": guests[45]["guest_id"],
            "guest_b": guests[88]["guest_id"],
            "reason": "Political debate friction at last winter reception.",
            "priority": "hard",
        },
        {
            "rule_id": "KAP_005",
            "guest_a": guests[120]["guest_id"],
            "guest_b": guests[195]["guest_id"],
            "reason": "Cousins who get too loud together near elders.",
            "priority": "soft",
        },
        {
            "rule_id": "KAP_006",
            "guest_a": guests[240]["guest_id"],
            "guest_b": guests[310]["guest_id"],
            "reason": "Former college roommates avoiding awkwardness.",
            "priority": "soft",
        },
    ]

    # Build simulated last-minute RSVP payload (6-person family)
    late_guests = [
        {
            "guest_id": "G401",
            "name": "Dada Kuldeep Chawla",
            "family_id": "FAM_LATE_01",
            "family_name": "Chawla Family (Last-Minute RSVP)",
            "side": "bride",
            "age_group": "elder",
            "role": "grandparent",
            "rsvp_status": "late_rsvp",
            "requires_wheelchair": True,
            "avoid_draught": True,
            "prefers_warm_table": True,
            "dietary": "veg",
        },
        {
            "guest_id": "G402",
            "name": "Dadi Pushpa Chawla",
            "family_id": "FAM_LATE_01",
            "family_name": "Chawla Family (Last-Minute RSVP)",
            "side": "bride",
            "age_group": "elder",
            "role": "grandparent",
            "rsvp_status": "late_rsvp",
            "requires_wheelchair": False,
            "avoid_draught": True,
            "prefers_warm_table": True,
            "dietary": "veg",
        },
        {
            "guest_id": "G403",
            "name": "Manoj Chawla",
            "family_id": "FAM_LATE_01",
            "family_name": "Chawla Family (Last-Minute RSVP)",
            "side": "bride",
            "age_group": "adult",
            "role": "relative",
            "rsvp_status": "late_rsvp",
            "requires_wheelchair": False,
            "avoid_draught": False,
            "prefers_warm_table": True,
            "dietary": "non_veg",
        },
        {
            "guest_id": "G404",
            "name": "Neelam Chawla",
            "family_id": "FAM_LATE_01",
            "family_name": "Chawla Family (Last-Minute RSVP)",
            "side": "bride",
            "age_group": "adult",
            "role": "relative",
            "rsvp_status": "late_rsvp",
            "requires_wheelchair": False,
            "avoid_draught": False,
            "prefers_warm_table": True,
            "dietary": "veg",
        },
        {
            "guest_id": "G405",
            "name": "Ishaan Chawla",
            "family_id": "FAM_LATE_01",
            "family_name": "Chawla Family (Last-Minute RSVP)",
            "side": "bride",
            "age_group": "young_adult",
            "role": "relative",
            "rsvp_status": "late_rsvp",
            "requires_wheelchair": False,
            "avoid_draught": False,
            "prefers_warm_table": False,
            "dietary": "non_veg",
        },
        {
            "guest_id": "G406",
            "name": "Anvi Chawla",
            "family_id": "FAM_LATE_01",
            "family_name": "Chawla Family (Last-Minute RSVP)",
            "side": "bride",
            "age_group": "child",
            "role": "relative",
            "rsvp_status": "late_rsvp",
            "requires_wheelchair": False,
            "avoid_draught": True,
            "prefers_warm_table": True,
            "dietary": "veg",
        },
    ]

    return {
        "schema_version": "1.0.0",
        "event": {
            "event_id": "WED_WINTER_2026",
            "title": "Sharma-Kapoor Winter Wedding Reception",
            "season": "winter",
            "venue_name": "Royal Courtyard & Shamiyana Grounds, Jaipur",
            "total_guests": len(guests),
            "notes": (
                "400 confirmed guests across 45 tables (450 seats). Warm tables have high demand "
                "(180 warm seats vs ~270 guests preferring warm). Includes 14 wheelchair guests, "
                "grandparents avoiding draughts, 6 keep-apart pairs, and a simulated 6-person late RSVP."
            ),
        },
        "tables": tables,
        "guests": guests,
        "constraints": {
            "keep_together_groups": keep_together_groups,
            "keep_apart_pairs": keep_apart_pairs,
            "solver_weights": {
                "warm_preference_bonus": 10,
                "draught_violation_penalty": 1000,
                "wheelchair_violation_penalty": 1000,
                "keep_apart_violation_penalty": 1000,
                "split_family_penalty": 200,
                "seat_churn_penalty": 25,
            },
        },
        "simulated_late_rsvp": {
            "family_id": "FAM_LATE_01",
            "family_name": "Chawla Family (Last-Minute RSVP)",
            "arrived_note": "Flight delayed in Delhi fog; 6-member family confirmed 2 hours before dinner.",
            "guests": late_guests,
            "keep_together_group": {
                "group_id": "KTG_FAM_LATE_01",
                "label": "Chawla Family (Last-Minute RSVP)",
                "guest_ids": [g["guest_id"] for g in late_guests],
                "priority": "hard",
            },
        },
    }


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    dataset = build_dataset()
    out_path = root / "demo_400.json"
    out_path.write_text(json.dumps(dataset, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {out_path} with {len(dataset['guests'])} guests and {len(dataset['tables'])} tables.")


if __name__ == "__main__":
    main()
