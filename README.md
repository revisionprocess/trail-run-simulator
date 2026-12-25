# Trail run simulator

Run real trails from your screen, first person. First region: Humboldt County, California (15 routes).

- **Three speeds:** real time, fast (10×) and hyper (60×), with your own pace from 4:00 to 18:00 per mile
- **Real routes:** geometry from OpenStreetMap via Overture Maps, with real elevation, shoreline and land cover
- **Hills matter:** pace slows on climbs using the Minetti energy-cost curve (can be turned off)
- **Two views:** Google Street View where photos exist within 30 m of the trail, and a drawn 3D trail everywhere else. In the drawn view the terrain is real and the individual trees are invented.

## Run it

No build step. `python3 -m http.server -d public 8000`, then open http://localhost:8000.
Keys: 1 / 2 / 3 for speed, space to pause, Esc for the trail list. Drag to look around, double-click to look ahead.

## Turn on Google Street View

1. In Google Cloud, create a project with billing on and enable **Maps JavaScript API**.
2. Create an API key. Restrict it to that API and to your site's address (HTTP referrer).
3. Set a daily quota on the API so a busy day can't surprise you.
4. Click **Add Google Street View** in the app and paste it (stays in your browser), or put it in `public/js/config.js` to turn it on for every visitor.

Google charges for panorama loads above a free allowance. The app creates two panorama objects per visit and reuses them; watch your first runs in the Cloud console to see how that is counted.

## Layout

| Path | What |
| --- | --- |
| `public/js/app.js` | Interface, run clock, pace |
| `public/js/streetview.js` | Street View lookup, preloading, crossfade |
| `public/js/world.js` | Drawn trail (three.js) |
| `public/js/trail.js` | Trail geometry, elevation, terrain lookups |
| `public/data/` | Baked trails |
| `tools/` | Scripts that bake them |

## Add trails or a new region

Add a row to `TR` in `tools/bake.py`. For a new region, also change the bounding box in the two fetch scripts. Then, from `tools/`:

```
pip install pyarrow shapely pillow numpy
mkdir -p cache
python3 fetch_overture.py
python3 fetch_base.py theme=base/type=land_cover/ cache/lc.parquet
python3 fetch_base.py theme=base/type=water/ cache/water.parquet
python3 fetch_base.py theme=divisions/type=division_area/ cache/div.parquet
python3 bake.py
```

`node tools/check.mjs` (from the repo root) flags suspicious elevation.

## Credits

© OpenStreetMap contributors (ODbL) and Overture Maps Foundation. Land cover from ESA WorldCover. Elevation from AWS Terrain Tiles (USGS 3DEP and others). three.js (MIT). Not for navigation.
