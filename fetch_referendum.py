"""Fetch 2026 (115年) National Referendum (第22案) nationwide + 22 county/city
results from vote.cec.gov.tw, save Markdown and export referendum.json.
"""

import json
import re
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

BASE_DIR = Path(r"c:\Antigravity\Canva")
TREE_URL = "https://vote.cec.gov.tw/2026-ref/assets/def/tree-compiled.2026-ref.min.json"
F1_URL = "https://vote.cec.gov.tw/2026-ref/zh-TW/F1/{code}000000000000.html"


class MultiTableParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_td = False
        self.cells = []
        self.cur = []

    def handle_starttag(self, tag, attrs):
        if tag == "td":
            self.in_td = True
            self.cur = []

    def handle_endtag(self, tag):
        if tag == "td" and self.in_td:
            self.in_td = False
            self.cells.append("".join(self.cur).strip())

    def handle_data(self, data):
        if self.in_td:
            self.cur.append(data)


def parse_ref_page(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    html = urllib.request.urlopen(req, timeout=15).read().decode("utf-8")
    st_m = re.search(r"已送投票所數/總投票所數:\s*(\d+/\d+)", html)
    p = MultiTableParser()
    p.feed(html)
    nums = p.cells
    agree = int(nums[0].replace(",", ""))
    disagree = int(nums[1].replace(",", ""))
    valid = int(nums[2].replace(",", ""))
    invalid = int(nums[3].replace(",", ""))
    total_votes = int(nums[4].replace(",", ""))
    electors = int(nums[5].replace(",", ""))
    turnout = float(nums[6].rstrip("%").strip())
    agree_rate = round(agree / valid * 100, 2) if valid else 0.0
    disagree_rate = round(disagree / valid * 100, 2) if valid else 0.0
    return {
        "stations": st_m.group(1) if st_m else "",
        "agree": agree,
        "disagree": disagree,
        "agree_rate": agree_rate,
        "disagree_rate": disagree_rate,
        "valid": valid,
        "invalid": invalid,
        "total_votes": total_votes,
        "electors": electors,
        "turnout": turnout,
    }


def main():
    tree = json.loads(urllib.request.urlopen(TREE_URL).read().decode("utf-8"))
    national = parse_ref_page(F1_URL.format(code="00000"))
    national["name"] = "全國"

    counties = {}
    county_list = []
    for area_id in tree["_AREAROOT"]["next"]:
        node = tree[area_id]
        code = node["serial"]["c"]
        name = node["zh"]
        data = parse_ref_page(F1_URL.format(code=code))
        data["city"] = name
        data["code"] = code
        counties[code] = data
        county_list.append(data)

    out_json = BASE_DIR / "2026_election_map" / "data" / "referendum.json"
    out_json.write_text(
        json.dumps({"case": "第22案", "national": national, "counties": counties}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    md_dir = BASE_DIR / "2026_election_results" / "04_全國性公民投票"
    md_dir.mkdir(parents=True, exist_ok=True)
    md_lines = [
        "# 2026年（115年）全國性公民投票 第22案 投票結果\n",
        "> 資料來源：中央選舉委員會「115年選舉計票資訊查詢網站」（https://vote.cec.gov.tw）\n",
        "## 全國總計\n",
        f"- 投票所進度：{national['stations']}",
        f"- 同意票數：**{national['agree']:,}**（{national['agree_rate']}%）",
        f"- 不同意票數：**{national['disagree']:,}**（{national['disagree_rate']}%）",
        f"- 有效票：{national['valid']:,}｜無效票：{national['invalid']:,}｜投票數：{national['total_votes']:,}",
        f"- 投票權人數：{national['electors']:,}｜投票率：{national['turnout']}%\n",
        "## 各縣市統計\n",
        "| 縣市 | 投票所 | 同意票數 (得票率) | 不同意票數 (得票率) | 投票權人數 | 投票率 |",
        "| :--- | :---: | ---: | ---: | ---: | ---: |",
    ]
    for c in county_list:
        md_lines.append(
            f"| {c['city']} | {c['stations']} | {c['agree']:,} ({c['agree_rate']}%) | {c['disagree']:,} ({c['disagree_rate']}%) | {c['electors']:,} | {c['turnout']}% |"
        )
    (md_dir / "第22案公民投票.md").write_text("\n".join(md_lines), encoding="utf-8")
    print(f"Referendum fetched! National: agree={national['agree']:,} ({national['agree_rate']}%), disagree={national['disagree']:,} ({national['disagree_rate']}%)")


if __name__ == "__main__":
    main()
