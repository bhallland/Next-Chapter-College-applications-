"""Build the local program finder data from public IPEDS and Census files."""

import argparse
import csv
import io
import json
import re
import urllib.request
import zipfile
from pathlib import Path


SOURCES = {
    "C2025_A.zip": "https://nces.ed.gov/ipeds/complete-data-files/C2025_A.zip",
    "HD2025.zip": "https://nces.ed.gov/ipeds/complete-data-files/HD2025.zip",
    "C2025_A_SAS.zip": "https://nces.ed.gov/ipeds/complete-data-files/C2025_A_SAS.zip",
    "zcta2025.zip": "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/2025_Gaz_zcta_national.zip",
    "HD2022.zip": "https://nces.ed.gov/ipeds/datacenter/data/HD2022.zip",
    "SFA2223.zip": "https://nces.ed.gov/ipeds/complete-data-files/SFA2223.zip",
}


def read_zip(name, source_dir, member=None):
    if source_dir:
        content = (source_dir / name).read_bytes()
    else:
        with urllib.request.urlopen(SOURCES[name], timeout=120) as response:
            content = response.read()
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        files = archive.namelist()
        if member:
            return archive.read(member).decode("utf-8-sig")
        if len(files) != 1:
            raise ValueError(f"Unexpected archive contents in {name}")
        return archive.read(files[0]).decode("cp1252" if name == "HD2022.zip" else "utf-8-sig")


def records(text, delimiter=","):
    return csv.DictReader(io.StringIO(text, newline=""), delimiter=delimiter)


def coordinate(value, limit):
    try:
        number = float(value)
    except ValueError:
        return None
    return number if -limit <= number <= limit else None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, help="Use previously downloaded source ZIPs")
    args = parser.parse_args()
    raw = {name: read_zip(name, args.source_dir, "sfa2223_RV.csv" if name == "SFA2223.zip" else None)
           for name in SOURCES}
    labels = dict(re.findall(r"'(\d{2}\.\d{4})'\s*=\s*'((?:[^']|'')*)'", raw["C2025_A_SAS.zip"]))
    labels = {code: title.replace("''", "'") for code, title in labels.items()}

    price_methods = {row["UNITID"]: row for row in records(raw["HD2022.zip"])}
    prices = {}
    for row in records(raw["SFA2223.zip"]):
        method = price_methods.get(row["UNITID"])
        if not method or method["RPTMTH"] != "1":
            continue
        field = {"1": "NPIST2", "2": "NPGRN2", "3": "NPGRN2"}.get(method["CONTROL"])
        if field and row["X" + field] == "R" and re.fullmatch(r"-?\d+", row[field]):
            prices[row["UNITID"]] = int(row[field])

    schools = {}
    for row in records(raw["HD2025.zip"]):
        if row["CYACTIVE"] != "1":
            continue
        lat, lon = coordinate(row["LATITUDE"], 90), coordinate(row["LONGITUD"], 180)
        if lat is None or lon is None or (lat == 0 and lon == 0):
            lat, lon = None, None
        schools[row["UNITID"]] = [
            row["INSTNM"], row["CITY"], row["STABBR"], lat, lon,
            row["WEBADDR"].strip(), row["APPLURL"].strip(), row["CONTROL"],
            prices.get(row["UNITID"]),
        ]

    programs = {}
    for row in records(raw["C2025_A.zip"]):
        code, school = row["CIPCODE"], row["UNITID"]
        if code == "99.0000" or not re.fullmatch(r"\d{2}\.\d{4}", code) or school not in schools:
            continue
        if code not in labels:
            raise ValueError(f"No IPEDS title for program {code}")
        programs.setdefault(code, set()).add(school)

    used_schools = {school for ids in programs.values() for school in ids}
    schools = {key: value for key, value in schools.items() if key in used_schools}
    zctas = {}
    for row in records(raw["zcta2025.zip"], "|"):
        lat = coordinate(row["INTPTLAT"], 90)
        lon = coordinate(row["INTPTLONG"], 180)
        if re.fullmatch(r"\d{5}", row["GEOID"]) and lat is not None and lon is not None:
            zctas[row["GEOID"]] = [lat, lon]

    if len(programs) < 1000 or len(schools) < 1000 or len(zctas) < 30000 or "48.0508" not in programs:
        raise ValueError("Source data is unexpectedly incomplete")
    result = {
        "programs": {code: [labels[code], sorted(ids)] for code, ids in sorted(programs.items())},
        "schools": schools,
        "zctas": zctas,
    }
    output = Path(__file__).with_name("program-data.js")
    output.write_text(
        "'use strict';\nwindow.nextChapterProgramData = "
        + json.dumps(result, ensure_ascii=True, separators=(",", ":"))
        + ";\n", encoding="utf-8"
    )
    print(f"Wrote {output.name}: {len(programs)} programs, {len(schools)} schools, {len(zctas)} ZCTAs")


if __name__ == "__main__":
    main()
