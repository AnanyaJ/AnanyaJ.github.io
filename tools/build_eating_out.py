#!/usr/bin/env python3
"""Build the chain-location and ZIP files that Plantnight's "Eating out near you" section loads.

Sources (both public; nothing is fetched while someone uses the page):
- All the Places (https://www.alltheplaces.xyz/, CC0): chain locations from each chain's own store locator.
- Census ZCTA Gazetteer: a representative latitude/longitude per ZIP Code Tabulation Area.

Output, split by 3-digit ZIP prefix so the page only loads the slice it needs:
- kind-eating-questionnaire/data/zips/<zip3>.json    {"94110": [37.7486, -122.4152], ...}
- kind-eating-questionnaire/data/places/<zip3>.json  {"chipotle": [[lat, lon], ...], ...}
  A location is listed under every prefix that has a ZIP within 3.5 miles of it, so a search
  from near a prefix border still finds it.
- kind-eating-questionnaire/data/chain_counts.json   {"chipotle": 4259, ...} (US locations; ranks chains when no ZIP is given)

Run monthly (see .github/workflows/eating-out-data.yml). If a chain's file is missing or empty in the
latest run, its last good locations are kept and it is flagged; a chain with no fresh data for 3 months
should be removed from CHAINS in eatingout.js.
"""
import io
import json
import math
import os
import sys
import urllib.request
import zipfile
from collections import defaultdict
from datetime import date

ROOT = os.path.join(os.path.dirname(__file__), '..', 'kind-eating-questionnaire', 'data')
# chain id in eatingout.js -> All the Places spider
SPIDERS = {
    'chipotle': 'chipotle',
    'sweetgreen': 'sweetgreen_us',
    'taco_bell': 'taco_bell_us',
    'panda_express': 'panda_express',
    'cheesecake_factory': 'the_cheesecake_factory',
    'pf_changs': 'pf_changs',
}
GAZETTEER = 'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/{y}_Gazetteer/{y}_Gaz_zcta_national.zip'
REACH_MILES = 3.5


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'plantnight-data-build'})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


def miles(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(h))


def load_zctas():
    for y in range(date.today().year, date.today().year - 4, -1):
        try:
            z = zipfile.ZipFile(io.BytesIO(get(GAZETTEER.format(y=y))))
            break
        except Exception:
            continue
    else:
        sys.exit('No Census ZCTA gazetteer found')
    lines = z.read(z.namelist()[0]).decode('utf-8', 'ignore').splitlines()
    head = [h.strip() for h in lines[0].split('|')]
    gi, la, lo = head.index('GEOID'), head.index('INTPTLAT'), head.index('INTPTLONG')
    out = {}
    for line in lines[1:]:
        f = [x.strip() for x in line.split('|')]
        if len(f) > lo:
            out[f[gi]] = (round(float(f[la]), 4), round(float(f[lo]), 4))
    return out


def load_chain(run, spider):
    url = f'https://alltheplaces-data.openaddresses.io/runs/{run}/output/{spider}.geojson'
    data = json.loads(get(url) or b'{}')
    pts = []
    for feat in data.get('features', []):
        g, p = feat.get('geometry') or {}, feat.get('properties') or {}
        if g.get('type') != 'Point' or p.get('addr:country', 'US') != 'US':
            continue
        lon, lat = g['coordinates'][:2]
        pts.append((round(lat, 4), round(lon, 4)))
    return pts


def main():
    run = json.loads(get('https://data.alltheplaces.xyz/runs/latest.json'))['run_id']
    zctas = load_zctas()
    grid = defaultdict(list)  # 0.1-degree cells -> zips
    for z, pt in zctas.items():
        grid[(int(pt[0] * 10), int(pt[1] * 10))].append(z)

    os.makedirs(os.path.join(ROOT, 'zips'), exist_ok=True)
    os.makedirs(os.path.join(ROOT, 'places'), exist_ok=True)
    by_prefix = defaultdict(dict)
    for z, pt in zctas.items():
        by_prefix[z[:3]][z] = list(pt)
    for p, zs in by_prefix.items():
        with open(os.path.join(ROOT, 'zips', f'{p}.json'), 'w') as f:
            json.dump(zs, f, separators=(',', ':'))

    counts_path = os.path.join(ROOT, 'chain_counts.json')
    old_counts = json.load(open(counts_path)) if os.path.exists(counts_path) else {}
    places = defaultdict(lambda: defaultdict(list))
    counts, flagged = {}, set()
    for chain, spider in SPIDERS.items():
        try:
            pts = load_chain(run, spider)
        except Exception as e:
            pts = []
            print(f'WARNING {chain}: {e}', file=sys.stderr)
        if not pts:  # keep this chain's last good locations
            print(f'FLAG {chain}: no locations in run {run}; keeping last good files', file=sys.stderr)
            flagged.add(chain)
            counts[chain] = old_counts.get(chain, 0)
            continue
        counts[chain] = len(pts)
        for pt in pts:
            near = set()
            ci, cj = int(pt[0] * 10), int(pt[1] * 10)
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    for z in grid.get((ci + di, cj + dj), []):
                        if miles(pt, zctas[z]) <= REACH_MILES:
                            near.add(z[:3])
            for p in near:
                places[p][chain].append(list(pt))

    place_dir = os.path.join(ROOT, 'places')
    for p in set(places) | {f[:-5] for f in os.listdir(place_dir) if f.endswith('.json')}:
        path = os.path.join(place_dir, f'{p}.json')
        old = json.load(open(path)) if os.path.exists(path) else {}
        merged = {c: v for c, v in old.items() if c in flagged}
        merged.update(places.get(p, {}))
        if merged:
            with open(path, 'w') as f:
                json.dump(merged, f, separators=(',', ':'))
        elif os.path.exists(path):
            os.remove(path)
    with open(counts_path, 'w') as f:
        json.dump({**counts, '_run': run, '_built': date.today().isoformat()}, f, indent=1)
    print(f'run {run}: ' + ', '.join(f'{c} {n}' for c, n in counts.items()))


if __name__ == '__main__':
    main()
