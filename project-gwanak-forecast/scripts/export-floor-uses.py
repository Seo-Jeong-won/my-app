"""층별개요에서 세부 용도를 추출한다. 원본 식별자·필지번호는 비공개 중간폴더에만 저장한다.

사용: python export-floor-uses.py 층별ZIP 표제부ZIP 위치중간JSON 비공개출력JSON
소유자 자료는 읽지 않으며, 공개 변환은 prepare-floor-facilities.mjs에서 수행한다.
"""
import json
import os
import sys
import time
import zipfile

sys.stdout.reconfigure(encoding="utf-8")
floor_zip = sys.argv[1]
title_zip = sys.argv[2]
location_file = sys.argv[3]
output_file = sys.argv[4]
with open(location_file, encoding="utf-8") as source:
    locations = json.load(source)
known_pnus = set()
for row in locations["buildings"]:
    known_pnus.add(row["pnu"])
for row in locations["targets"]:
    known_pnus.add(row["pnu"])

regions = {b"11620", b"11590", b"11545", b"11530", b"11560", b"11650"}
uses = {}
buildings = {}
count = 0
kept = 0
started = time.time()
with zipfile.ZipFile(floor_zip) as archive:
    names = []
    for name in archive.namelist():
        if name.endswith(".txt"):
            names.append(name)
    with archive.open(names[0]) as rows:
        for raw in rows:
            count += 1
            prefix = raw.split(b"|", 5)
            if len(prefix) < 6 or prefix[4] not in regions:
                continue
            r = raw.rstrip(b"\r\n").split(b"|")
            if len(r) < 32 or r[31] == b"1":
                continue
            code = r[25].decode("utf-8").strip()
            name = r[26].decode("utf-8").strip()
            if not code or code[:2] in {"01", "02"} or not name:
                continue
            area_text = r[28].decode("utf-8").strip()
            if not area_text.replace(".", "", 1).isdigit():
                continue
            area = float(area_text)
            if area <= 0:
                continue
            land_type = {b"0": b"1", b"1": b"2", b"2": b"3"}.get(r[6], b"1")
            pnu = (r[4] + r[5] + land_type + r[7].zfill(4) + r[8].zfill(4)).decode("utf-8")
            if pnu not in known_pnus:
                continue
            pk = r[0].decode("utf-8")
            if pk not in buildings:
                buildings[pk] = {"pnu": pnu, "uses": {}, "approval": "", "area": None}
            item = buildings[pk]["uses"]
            item[code] = item.get(code, 0) + area
            uses[code] = name
            kept += 1
            if kept % 50000 == 0:
                print(json.dumps({"phase": "floor", "rows": count, "keptFloors": kept, "buildings": len(buildings), "seconds": round(time.time() - started)}), flush=True)
print(json.dumps({"phase": "floor complete", "rows": count, "keptFloors": kept, "buildings": len(buildings), "uses": len(uses), "seconds": round(time.time() - started)}), flush=True)

# 여러 건물이 같은 필지에 있으면 사용승인일·연면적으로 위치를 구분한다.
matched = 0
with zipfile.ZipFile(title_zip) as archive:
    names = []
    for name in archive.namelist():
        if name.endswith(".txt"):
            names.append(name)
    with archive.open(names[0]) as rows:
        for raw in rows:
            pk = raw.split(b"|", 1)[0].decode("utf-8")
            if pk not in buildings:
                continue
            r = raw.rstrip(b"\r\n").split(b"|")
            if len(r) < 61:
                continue
            buildings[pk]["approval"] = r[60].decode("utf-8").replace("-", "")[:8]
            area_text = r[28].decode("utf-8").strip()
            if area_text.replace(".", "", 1).isdigit():
                buildings[pk]["area"] = float(area_text)
            matched += 1

os.makedirs(os.path.dirname(os.path.abspath(output_file)), exist_ok=True)
with open(output_file, "w", encoding="utf-8") as destination:
    json.dump({"uses": uses, "buildings": buildings, "floorRows": count, "keptFloors": kept, "titleMatched": matched}, destination, ensure_ascii=False, separators=(",", ":"))
print(json.dumps({"phase": "complete", "buildings": len(buildings), "titleMatched": matched, "seconds": round(time.time() - started)}), flush=True)
