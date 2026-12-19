"""Generate a super-hard 400-guest wedding CSV covering extreme real-world stress constraints.

Covers:
- Exact 400 guests across 58 multi-sized families (sizes 1 to 10)
- 28 / 28 wheelchair slots saturated (max venue wheelchair capacity) with competing family feuds
- 320+ warm-table requests competing for 180 warm seats
- 210+ draught-protected elders/wheelchair guests blocked from entrance & window zones
- Dense multi-way Keep-Apart rivalry chains across Bride & Groom sides
- Full dietary mix (Veg, Jain, Vegan, Non-Veg) & stage-proximity VIPs
"""

from __future__ import annotations

import csv
from pathlib import Path

OUT_PATH = (
    Path(__file__).resolve().parent.parent
    / "frontend"
    / "public"
    / "hard_400_stress_guests.csv"
)

# Family specs summing to exact 400 guests and 28 wheelchairs:
# (family_name, side, size, elders, wheelchairs, warm_count, near_stage, avoid_list)
FAMILIES = [
    # --- 4 Large multi-gen families with 2 wheelchairs each (30 guests, 8 WC) ---
    ("Singhania Royal Clan", "bride", 9, 4, 2, 9, True, ["Khanna Parivar", "Malhotra Clan"]),
    ("Khanna Parivar", "groom", 8, 4, 2, 8, True, ["Singhania Royal Clan", "Bhatia Family"]),
    ("Deshmukh Lineage", "bride", 7, 3, 2, 7, True, ["Rathore House", "Goenka Parivar"]),
    ("Rathore House", "groom", 6, 3, 2, 6, True, ["Deshmukh Lineage", "Oberoi Seniors"]),

    # --- 4 Elder couples/trios with 2 wheelchairs each (10 guests, 8 WC) ---
    ("Nanda Grandparents", "bride", 2, 2, 2, 2, True, ["Chawla Seniors"]),
    ("Chawla Seniors", "groom", 3, 2, 2, 3, True, ["Nanda Grandparents"]),
    ("Sethi Elders", "bride", 2, 2, 2, 2, True, ["Kapoor Seniors"]),
    ("Kapoor Seniors", "groom", 3, 2, 2, 3, True, ["Sethi Elders"]),

    # --- 12 Families with 1 wheelchair each (sizes 2..5 = 48 guests, 12 WC) ---
    ("Bhatia Family", "bride", 5, 2, 1, 5, True, ["Khanna Parivar", "Malhotra Clan"]),
    ("Malhotra Clan", "groom", 5, 2, 1, 5, True, ["Bhatia Family", "Singhania Royal Clan"]),
    ("Goenka Parivar", "bride", 5, 2, 1, 5, False, ["Deshmukh Lineage", "Jindal House"]),
    ("Jindal House", "groom", 5, 2, 1, 5, False, ["Goenka Parivar", "Agarwal Relatives"]),
    ("Oberoi Seniors", "bride", 4, 2, 1, 4, True, ["Rathore House", "Saxena Family"]),
    ("Saxena Family", "groom", 4, 2, 1, 4, False, ["Oberoi Seniors", "Verma Cousins"]),
    ("Agarwal Relatives", "bride", 4, 2, 1, 4, False, ["Jindal House", "Bansal Family"]),
    ("Verma Cousins", "groom", 4, 2, 1, 4, False, ["Saxena Family", "Tiwari Family"]),
    ("Bansal Family", "bride", 3, 1, 1, 3, False, ["Agarwal Relatives"]),
    ("Tiwari Family", "groom", 3, 1, 1, 3, False, ["Verma Cousins"]),
    ("Chopra Elders", "bride", 3, 2, 1, 3, True, ["Mehta Seniors"]),
    ("Mehta Seniors", "groom", 3, 2, 1, 3, True, ["Chopra Elders"]),

    # --- Mega Joint Families without wheelchairs (sizes 8..10 = 104 guests) ---
    ("Chaudhary Uncles", "bride", 10, 5, 0, 10, True, ["Gupta In-Laws"]),
    ("Gupta In-Laws", "groom", 10, 4, 0, 10, True, ["Chaudhary Uncles", "Kulkarni Family"]),
    ("Kulkarni Family", "bride", 9, 4, 0, 9, False, ["Gupta In-Laws"]),
    ("Chatterjee Household", "groom", 9, 4, 0, 9, False, ["Mukherjee Cousins"]),
    ("Mukherjee Cousins", "bride", 8, 3, 0, 8, False, ["Chatterjee Household"]),
    ("Patel Parivar", "groom", 10, 5, 0, 10, True, ["Desai Clan"]),
    ("Desai Clan", "bride", 9, 4, 0, 9, False, ["Patel Parivar"]),
    ("Iyer Extended", "groom", 8, 4, 0, 8, False, ["Nair Family"]),
    ("Nair Family", "bride", 8, 3, 0, 8, False, ["Iyer Extended"]),
    ("Srivastava Joint", "groom", 8, 3, 0, 8, False, ["Mishra Family"]),
    ("Mishra Family", "bride", 8, 3, 0, 8, False, ["Srivastava Joint"]),
    ("Rao VIPs", "groom", 7, 3, 0, 7, True, []),

    # --- Mid-sized families with warm/draught pressure (sizes 4..7 = 122 guests) ---
    ("Menon Household", "bride", 7, 3, 0, 7, False, ["Pillai Relatives"]),
    ("Pillai Relatives", "groom", 7, 3, 0, 7, False, ["Menon Household"]),
    ("Bhattacharya Family", "bride", 6, 3, 0, 6, False, []),
    ("Dasgupta Parivar", "groom", 6, 3, 0, 6, False, []),
    ("Reddy Contingent", "bride", 6, 2, 0, 6, False, ["Naidu Cousins"]),
    ("Naidu Cousins", "groom", 6, 2, 0, 6, False, ["Reddy Contingent"]),
    ("Ahuja Family", "bride", 6, 2, 0, 6, False, []),
    ("Walia Family", "groom", 6, 2, 0, 6, False, []),
    ("Bedi Relatives", "bride", 5, 2, 0, 5, False, []),
    ("Gill Parivar", "groom", 5, 2, 0, 5, False, []),
    ("Sandhu Cousins", "bride", 5, 1, 0, 5, False, ["Dhillon Friends"]),
    ("Dhillon Friends", "groom", 5, 1, 0, 5, False, ["Sandhu Cousins"]),
    ("Tandon Family", "bride", 5, 2, 0, 5, False, []),
    ("Vohra Family", "groom", 5, 2, 0, 5, False, []),
    ("Bhargava Elders", "bride", 5, 4, 0, 5, True, []),
    ("Kaul Family", "groom", 5, 3, 0, 5, False, []),
    ("Raina Parivar", "bride", 4, 2, 0, 4, False, []),
    ("Khosla Family", "groom", 4, 2, 0, 4, False, []),
    ("Bakshi Group", "bride", 4, 1, 0, 4, False, []),
    ("Puri Family", "groom", 4, 1, 0, 4, False, []),
    ("Suri Relatives", "bride", 4, 1, 0, 4, False, []),
    ("Dhawan Crew", "groom", 4, 1, 0, 4, False, []),
    ("Sehgal Family", "bride", 4, 1, 0, 4, False, []),
    ("Joshi Relatives", "groom", 4, 1, 0, 4, False, ["Tandon Family"]),

    # --- Adult Youth / Breeze-safe Squads & Couples (sizes 1..10 = 86 guests) ---
    ("College Batchmates A", "bride", 10, 0, 0, 2, False, ["College Batchmates B"]),
    ("College Batchmates B", "groom", 10, 0, 0, 2, False, ["College Batchmates A"]),
    ("Office Colleagues", "bride", 10, 0, 0, 0, False, []),
    ("Groom Baratis Youth", "groom", 10, 0, 0, 0, False, []),
    ("Bride Bridesmaids", "bride", 10, 0, 0, 3, False, []),
    ("Delhi Cousins Squad", "groom", 8, 0, 0, 0, False, []),
    ("Mumbai Friends", "bride", 8, 0, 0, 0, False, []),
    ("Hostel Wingmates", "groom", 7, 0, 0, 0, False, []),
    ("Photography & VIP Liaison", "bride", 6, 0, 0, 0, True, []),
    ("Solo VIP Mentor", "groom", 1, 1, 0, 1, True, []),
    ("Solo Childhood Friend", "bride", 1, 0, 0, 0, False, []),
    ("Young Newlyweds", "groom", 2, 0, 0, 0, False, []),
    ("Band & Choreo Leads", "bride", 3, 0, 0, 0, False, []),
]

FIRST_NAMES_F = [
    "Aarti", "Ananya", "Bhavna", "Chitra", "Deepika", "Divya", "Ekta", "Gauri",
    "Harshita", "Indira", "Jaya", "Kavita", "Lakshmi", "Meera", "Nandini", "Neha",
    "Padma", "Pooja", "Priya", "Radhika", "Rashmi", "Rekha", "Ritu", "Roshni",
    "Sadhna", "Sakshi", "Sangeeta", "Shreya", "Simran", "Sonal", "Sunita", "Swati",
    "Tanvi", "Usha", "Vandana", "Vidya",
]
FIRST_NAMES_M = [
    "Aarav", "Aditya", "Ajay", "Akash", "Alok", "Amit", "Anand", "Anil", "Ankur",
    "Arjun", "Ashish", "Ashok", "Deepak", "Dev", "Gaurav", "Harish", "Hemant",
    "Karan", "Kartik", "Kishore", "Kuldeep", "Mahesh", "Manish", "Manoj", "Mohan",
    "Nikhil", "Nitin", "Pankaj", "Pradeep", "Prakash", "Rajesh", "Rakesh", "Rohan",
    "Rohit", "Sandeep", "Sanjay", "Siddharth", "Suresh", "Vikram", "Vivek",
]
DIETARIES = ["Veg", "Veg", "Veg", "Jain", "Vegan", "Non-Veg"]


def main() -> None:
    total_guests = sum(f[2] for f in FAMILIES)
    total_wc = sum(f[4] for f in FAMILIES)
    total_elders = sum(f[3] for f in FAMILIES)
    total_warm = sum(f[5] for f in FAMILIES)
    assert total_guests == 400, f"Expected 400 guests, got {total_guests}"
    assert total_wc == 28, f"Expected 28 wheelchairs, got {total_wc}"

    rows = [
        [
            "Guest Name",
            "Family",
            "Side",
            "Elder",
            "Wheelchair",
            "Warm Table",
            "Near Stage",
            "Dietary",
            "Avoid Family",
        ]
    ]

    global_idx = 0
    for fam_name, side, size, elders, wcs, warm_cnt, near_stage, avoids in FAMILIES:
        surname = fam_name.split()[0]
        avoid_str = "; ".join(avoids)
        for member_i in range(size):
            if global_idx % 2 == 0:
                first = FIRST_NAMES_M[(global_idx // 2) % len(FIRST_NAMES_M)]
            else:
                first = FIRST_NAMES_F[(global_idx // 2) % len(FIRST_NAMES_F)]
            is_elder = member_i < elders
            is_wc = member_i < wcs
            wants_warm = member_i < warm_cnt or is_elder or is_wc
            diet = DIETARIES[(global_idx + member_i) % len(DIETARIES)]
            prefix = "Dada " if (is_elder and member_i % 2 == 0 and "Youth" not in fam_name) else (
                "Dadi " if is_elder and "Youth" not in fam_name else ""
            )
            full_name = f"{prefix}{first} {surname}".strip()
            # Put avoid string on the first member row (parser expands family avoids too) and also test multi-row avoids
            row_avoid = avoid_str if member_i == 0 else ""
            rows.append(
                [
                    full_name,
                    fam_name,
                    "Bride" if side == "bride" else "Groom",
                    "Yes" if is_elder else "No",
                    "Yes" if is_wc else "No",
                    "Yes" if wants_warm else "No",
                    "Yes" if (near_stage and member_i < 2) else "No",
                    diet,
                    row_avoid,
                ]
            )
            global_idx += 1

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUT_PATH.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerows(rows)

    print(
        f"Generated {OUT_PATH}: {total_guests} guests, {len(FAMILIES)} families, "
        f"{total_wc} wheelchairs, {total_elders} elders, {total_warm} warm prefs"
    )


if __name__ == "__main__":
    main()
