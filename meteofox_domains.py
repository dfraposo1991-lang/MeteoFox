"""Geographic bounds (west, east, south, north) for MeteoFox forecast grids."""

LEGACY_AREA_A = (-49, 19, 22.5, 50.5)
PREVIOUS_AREA_A = (-49, 25, 22.5, 65)
AREA_A = (-49, 30, 17, 65)
AREA_A_REVISION = "a3"
AREA_B = (-10, -6, 36.9, 42.2)
LEGACY_AREA_C = (-65, 25, 25, 65)

def axes(bounds=AREA_A, resolution=.25):
    import numpy as np
    w,e,s,n = bounds
    return np.linspace(w,e,round((e-w)/resolution)+1), np.linspace(s,n,round((n-s)/resolution)+1)


def restored(*products):
    """Products already validated and staged for this workflow's cycle."""
    import os
    return set(products).issubset(os.environ.get("ECMWF_RESTORED", "").split(","))
