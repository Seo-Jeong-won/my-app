"""이미 계산한 집-연 분석표를 건물-연으로 집계한다. 소유자 원자료는 읽지 않는다.

입력: 연구 폴더, 비공개 중간파일 출력 폴더, 호환 라이브러리 폴더(선택).
공개 파일에는 이 스크립트의 중간 CSV를 복사하지 않는다.
"""
import os
import sys

if len(sys.argv) > 3:
    sys.path.insert(0, os.path.abspath(sys.argv[3]))

# 이 변환에는 Arrow 가속기를 사용하지 않는다.
sys.modules["pyarrow"] = None
import pandas as pd

research = os.path.abspath(sys.argv[1])
output = os.path.abspath(sys.argv[2])
os.makedirs(output, exist_ok=True)
dm = os.path.join(research, "분석_작업파일", "dm_out")

# 두 입력 모두 이미 비식별 필드로 계산한 분석 중간표다.
f = pd.read_pickle(os.path.join(dm, "f_adj.pkl"))
f = f[["pk", "house", "kind", "연도", "f", "o", "격자ID", "법정상태", "정비범주", "층_원래", "층_둘다"]].copy()
h = pd.read_pickle(os.path.join(dm, "H.pkl"))
nho = h.groupby("pk").house.nunique()
del h
f["w"] = 1 / f.pk.map(nho)
f["wf"] = f.w * f.f
f["wo"] = f.w * f.o
for layer, column in [("층_원래", "expectedBase"), ("층_둘다", "expectedAdjusted")]:
    sums = f.groupby(layer)[["wf", "wo"]].transform("sum")
    f[column] = f.wf * sums.wo / sums.wf

g = f.groupby(["pk", "연도"]).agg({"f": "sum", "o": "sum", "wf": "sum", "wo": "sum", "expectedBase": "sum", "expectedAdjusted": "sum", "격자ID": "first", "법정상태": "first", "정비범주": "first"}).reset_index()
e = pd.read_pickle(os.path.join(dm, "e_adj.pkl"))
e = e.loc[~e["일괄"], ["pk", "house", "date", "연도"]].drop_duplicates(["house", "date"])
counts = e.groupby(["pk", "연도"]).size().rename("eventCount").reset_index()
g = g.merge(counts, on=["pk", "연도"], how="left")
g["eventCount"] = g.eventCount.fillna(0).astype(int)
g["units"] = g.pk.map(nho)
g.to_csv(os.path.join(output, "building-years.csv"), index=False, encoding="utf-8-sig", float_format="%.8f")

# 기존 연도별 격자 집계와 모집단·가중치가 같은지 확인한다.
original = pd.read_csv(os.path.join(research, "분석_이전_핫스팟", "건물비율", "격자_연도별_GiStar_건물비율.csv"), encoding="utf-8-sig")
grid = g.groupby(["격자ID", "연도"])[["wf", "wo", "expectedBase", "expectedAdjusted"]].sum().reset_index()
check = original.merge(grid, on=["격자ID", "연도"], validate="one_to_one")
for source, rebuilt in [("관측건물연", "wf"), ("이전건물몫", "wo"), ("WE_원래", "expectedBase"), ("WE_둘다", "expectedAdjusted")]:
    assert (check[source] - check[rebuilt]).abs().max() < 0.0011
assert len(check) == len(original)

cells = pd.read_pickle(os.path.join(dm, "nonzone_cells.pkl"))
cells[["격자ID", "grp", "핫스팟연도"]].to_csv(os.path.join(output, "case-cells.csv"), index=False, encoding="utf-8-sig")
print("PASS: building-years", len(g), "buildings", g.pk.nunique(), "matched grid-years", len(check))
