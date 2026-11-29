"""Convert 2026_election_results Markdown files + CEC tree into structured JSON
for the interactive Taiwan election map web app.
"""

import json
import re
import urllib.request
from pathlib import Path

BASE_DIR = Path(r"c:\Antigravity\Canva")
MD_DIR = BASE_DIR / "2026_election_results"
OUT_DATA = BASE_DIR / "2026_election_map" / "data"
TREE_URL = "https://vote.cec.gov.tw/2026-local/assets/def/tree-compiled.2026-local.min.json"


def parse_md_table(lines: list[str], start_idx: int) -> tuple[list[dict], int]:
    """Parse a Markdown candidate table starting at header line."""
    candidates = []
    i = start_idx + 2  # skip header and separator
    while i < len(lines) and lines[i].startswith("|"):
        parts = [p.strip() for p in lines[i].split("|")[1:-1]]
        if len(parts) >= 7:
            note, no, name, gender, votes_raw, rate_raw, party = parts[0], parts[1], parts[2], parts[3], parts[4], parts[5], parts[6]
        elif len(parts) == 6:
            note, no, name, gender, votes_raw, rate_raw, party = "", parts[0], parts[1], parts[2], parts[3], parts[4], parts[5]
        else:
            i += 1
            continue
        votes_str = votes_raw.replace(",", "")
        rate_str = rate_raw.rstrip("%")
        candidates.append({
            "note": note,
            "no": no,
            "name": name,
            "gender": gender,
            "votes": int(votes_str) if votes_str.isdigit() else 0,
            "rate": float(rate_str) if rate_str else 0.0,
            "party": party,
        })
        i += 1
    return candidates, i


def parse_mayors(city_code_map: dict[str, str]) -> dict:
    md_path = MD_DIR / "01_直轄市長及縣市長" / "縣市長得票數.md"
    lines = md_path.read_text(encoding="utf-8").splitlines()
    result = {}
    i = 0
    while i < len(lines):
        m = re.match(r"^##\s+(.+?)（(.+?)）$", lines[i])
        if m:
            city, mtype = m.group(1), m.group(2)
            code = city_code_map[city]
            meta_line = lines[i + 2] if i + 2 < len(lines) else ""
            seats_m = re.search(r"應選人數：(\d+)", meta_line)
            st_m = re.search(r"已送投票所：(\d+/\d+)", meta_line)
            up_m = re.search(r"資料更新時間：(.+)$", meta_line)
            # Find table
            j = i + 3
            while j < len(lines) and not lines[j].startswith("| 註記") and not lines[j].startswith("| 號次"):
                j += 1
            cands, next_i = parse_md_table(lines, j)
            result[code] = {
                "city": city,
                "code": code,
                "type": mtype,
                "seats": int(seats_m.group(1)) if seats_m else 1,
                "stations": st_m.group(1) if st_m else "",
                "updated_at": up_m.group(1).strip() if up_m else "",
                "candidates": cands,
            }
            i = next_i
        else:
            i += 1
    return result


def parse_councilors(city_code_map: dict[str, str]) -> dict:
    c_dir = MD_DIR / "02_直轄市議員及縣市議員"
    result = {}
    for md_path in sorted(c_dir.glob("*.md")):
        city, ctype = md_path.stem.split("_", 1)
        code = city_code_map[city]
        lines = md_path.read_text(encoding="utf-8").splitlines()
        constituencies = []
        i = 0
        while i < len(lines):
            m = re.match(r"^##\s+(.+)$", lines[i])
            if m:
                heading = m.group(1)
                dist_m = re.search(r"（([^）]+)）$", heading)
                # Exclude (平地原住民) / (山地原住民) if no districts
                districts = []
                if dist_m and dist_m.group(1) not in ("平地原住民", "山地原住民"):
                    districts = [d.strip() for d in dist_m.group(1).split("、")]
                meta_line = lines[i + 2] if i + 2 < len(lines) else ""
                seats_m = re.search(r"應選人數：(\d+)", meta_line)
                women_m = re.search(r"婦女應當選名額：(\d+)", meta_line)
                st_m = re.search(r"已送投票所：(\d+/\d+)", meta_line)
                up_m = re.search(r"資料更新時間：(.+)$", meta_line)
                j = i + 3
                while j < len(lines) and not lines[j].startswith("| 註記") and not lines[j].startswith("| 號次"):
                    j += 1
                cands, next_i = parse_md_table(lines, j)
                constituencies.append({
                    "name": heading,
                    "districts": districts,
                    "is_indigenous": ("平地原住民" in heading or "山地原住民" in heading),
                    "seats": int(seats_m.group(1)) if seats_m else 1,
                    "women_quota": int(women_m.group(1)) if women_m else 0,
                    "stations": st_m.group(1) if st_m else "",
                    "updated_at": up_m.group(1).strip() if up_m else "",
                    "candidates": cands,
                })
                i = next_i
            else:
                i += 1
        result[code] = {
            "city": city,
            "code": code,
            "type": ctype,
            "constituencies": constituencies,
        }
    return result


def parse_villages(city_code_map: dict[str, str]) -> dict:
    v_dir = MD_DIR / "03_村里長"
    v_out = OUT_DATA / "villages"
    v_out.mkdir(parents=True, exist_ok=True)
    summary = {}
    for md_path in sorted(v_dir.glob("*.md")):
        city = md_path.stem.split("_", 1)[0]
        code = city_code_map[city]
        lines = md_path.read_text(encoding="utf-8").splitlines()
        districts = {}
        cur_dist = None
        i = 0
        while i < len(lines):
            dm = re.match(r"^##\s+(.+?)（共\s+\d+\s+村里）$", lines[i])
            if dm:
                cur_dist = dm.group(1)
                districts[cur_dist] = {}
                i += 1
                continue
            vm = re.match(r"^###\s+(.+?)（應選\s+(\d+)\s+人｜投票所\s+(\d+/\d+)｜更新\s*(.*?)）$", lines[i])
            if vm and cur_dist is not None:
                v_name = vm.group(1)
                j = i + 2
                while j < len(lines) and not lines[j].startswith("| 註記") and not lines[j].startswith("| 號次"):
                    j += 1
                cands, next_i = parse_md_table(lines, j)
                districts[cur_dist][v_name] = {
                    "seats": int(vm.group(2)),
                    "stations": vm.group(3),
                    "updated_at": vm.group(4).strip(),
                    "candidates": cands,
                }
                i = next_i
                continue
            i += 1
        (v_out / f"{code}.json").write_text(
            json.dumps({"city": city, "code": code, "districts": districts}, ensure_ascii=False),
            encoding="utf-8",
        )
        summary[code] = {"city": city, "districts": list(districts.keys())}
    return summary


def main():
    OUT_DATA.mkdir(parents=True, exist_ok=True)
    tree = json.loads(urllib.request.urlopen(TREE_URL).read().decode("utf-8"))
    city_order = []
    city_code_map = {}
    for area_id in tree["_AREAROOT"]["next"]:
        node = tree[area_id]
        city_code_map[node["zh"]] = node["serial"]["c"]
        city_order.append({"city": node["zh"], "code": node["serial"]["c"], "tags": node.get("tags", [])})

    mayors = parse_mayors(city_code_map)
    councilors = parse_councilors(city_code_map)
    village_index = parse_villages(city_code_map)

    (OUT_DATA / "meta.json").write_text(json.dumps({"cities": city_order, "village_index": village_index}, ensure_ascii=False), encoding="utf-8")
    (OUT_DATA / "mayors.json").write_text(json.dumps(mayors, ensure_ascii=False), encoding="utf-8")
    (OUT_DATA / "councilors.json").write_text(json.dumps(councilors, ensure_ascii=False), encoding="utf-8")
    print("Exported JSON data:", len(mayors), "mayors,", len(councilors), "councilor cities,", len(village_index), "village cities")


if __name__ == "__main__":
    main()
