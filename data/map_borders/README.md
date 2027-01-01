# Natural Earth borders – exact geometry, version 1

Natural Earth 1:50m Admin 0 Countries, public domain: https://www.naturalearthdata.com/about/terms-of-use/

Source used by the existing map: https://raw.githubusercontent.com/nvkelso/natural-earth-vector/9380cca83db5f9aef52d5e762765100745f84b27/geojson/ne_50m_admin_0_countries.geojson
Source SHA-256: `3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb`.

The 242 source features are partitioned by intersection of the original bounding box with forecast Area A. Geometry and bounding boxes retain every original coordinate exactly, without simplification, reprojection or clipping. Non-rendered country properties are not included. The source feature index is retained to avoid duplication if a browser requires source fallback. The compressed versioned files are immutable static geographic assets (not meteorological outputs). `manifest-v1.json` records SHA-256 and sizes.

Reproduce offline from a saved copy of the exact source with `python scripts/pack_map_borders.py SOURCE data/map_borders`. Verify coordinates before changing a version; keep older versioned assets available to cached clients.
