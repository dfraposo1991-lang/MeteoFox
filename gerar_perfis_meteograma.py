"""Publish optional IFS profiles for point meteograms on the regional 0.25° grid."""
from base64 import b64encode
from datetime import datetime, timedelta
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from concurrent.futures import ThreadPoolExecutor, as_completed

import numpy as np

from gerar_produtos_experimentais import request
from meteofox_domains import AREA_A


LEVELS = (1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100)
UNITS = {"sp": {"Pa"}, "2t": {"K"}, "2d": {"K"}, "t": {"K"},
         "q": {"kg kg**-1", "kg kg-1", "kg/kg"}, "vis": {"m"}}


def read_fields(path, run, step, parameters, levels=None):
    from eccodes import codes_get, codes_get_array, codes_grib_new_from_file, codes_release

    fields = {}
    grid = None
    with path.open("rb") as stream:
        while (message := codes_grib_new_from_file(stream)) is not None:
            try:
                param = codes_get(message, "shortName")
                if param not in parameters:
                    continue
                level = int(codes_get(message, "level")) if levels else None
                if levels and level not in levels:
                    continue
                if (int(codes_get(message, "dataDate")) != int(run.strftime("%Y%m%d"))
                        or int(codes_get(message, "dataTime")) != run.hour * 100
                        or int(codes_get(message, "endStep")) != step
                        or codes_get(message, "units") not in UNITS[param]):
                    raise ValueError(f"GRIB incompatível: {param}, +{step}")
                nx, ny = (int(codes_get(message, key)) for key in ("Ni", "Nj"))
                lon = codes_get_array(message, "longitudes").reshape(ny, nx)[0]
                lon = (lon + 180) % 360 - 180
                lat = codes_get_array(message, "latitudes").reshape(ny, nx)[:, 0]
                west, east, south, north = AREA_A
                ix = np.flatnonzero((lon >= west) & (lon <= east))
                iy = np.flatnonzero((lat >= south) & (lat <= north))
                ix, iy = ix[np.argsort(lon[ix])], iy[np.argsort(lat[iy])]
                x, y = lon[ix], lat[iy]
                if (not np.array_equal(x, np.arange(west, east + .25, .25))
                        or not np.array_equal(y, np.arange(south, north + .25, .25))):
                    raise ValueError("Grelha IFS incompatível")
                grid = (x, y)
                values = codes_get_array(message, "values").reshape(ny, nx)[np.ix_(iy, ix)]
                fields[param, level] = np.where(np.abs(values) < 1e9, values, np.nan)
            finally:
                codes_release(message)
    return grid, fields


def middle_cloud_base(samples, surface_pressure, coverage):
    """Pack the bounding level indices of the first supported middle-cloud base."""
    height, previous_pressure, wetness = samples[0]
    previous_height = height.copy()
    previous_wetness = wetness.copy()
    previous_index = np.zeros(height.shape, dtype=np.uint8)
    bounds = np.zeros(height.shape, dtype=np.uint8)
    for index, (height, pressure, wetness) in enumerate(samples[1:], 1):
        valid = np.isfinite(wetness)
        crossing = ((bounds == 0) & (coverage >= 62.5) & (previous_wetness < 1)
                    & (wetness >= 1) & (height > previous_height))
        if crossing.any():
            fraction = (1 - previous_wetness[crossing]) / (wetness[crossing] - previous_wetness[crossing])
            base_pressure = previous_pressure[crossing] * (pressure / previous_pressure[crossing]) ** fraction
            sigma = base_pressure / surface_pressure[crossing]
            accepted = crossing.copy()
            accepted[crossing] = (sigma > .45) & (sigma <= .8)
            # Each nibble stores a level index plus one; zero is unavailable.
            bounds[accepted] = (previous_index[accepted] + 1) | ((index + 1) << 4)
        previous_pressure = np.where(valid, pressure, previous_pressure)
        previous_height = np.where(valid, height, previous_height)
        previous_wetness = np.where(valid, wetness, previous_wetness)
        previous_index[valid] = index
    return bounds


def low_cloud_base(surface, coverage):
    """Encode the surface LCL in whole feet plus one, with zero for no estimate."""
    t = surface["2t", None]
    td = surface["2d", None]
    # Apply the same thermodynamic check and height formula as the Ceiling.
    valid = ((t > 150) & (t < 350) & (td > 150) & (td < 350) & (td <= t + .5)
             & (coverage >= 55) & (coverage < 62.5))
    lcl_ft = 125 * np.maximum(t - td, 0) * 3.280839895
    return np.where(valid, np.rint(lcl_ft) + 1, 0).astype("<u4")


def cloud_levels(surface, pressure, coverage, levels):
    """Estimate AGL heights and classify each valid thermodynamic sample."""
    sp = surface["sp", None] / 100
    surface_t = surface["2t", None]
    surface_td = surface["2d", None]
    previous_pressure = sp.copy()
    previous_t = surface_t.copy()
    height = np.zeros_like(sp)

    def saturation(celsius):
        return 6.112 * np.exp(17.67 * celsius / (celsius + 243.5))

    def encode(p, temp_k, vapour, valid):
        temp = temp_k - 273.15
        rh = 100 * vapour / saturation(temp)
        gamma = np.log(np.maximum(vapour, 1e-8) / 6.112)
        delta = temp - 243.5 * gamma / (17.67 - gamma)
        ice_saturation = 6.112 * np.exp(22.46 * temp / (temp + 272.62))
        sigma = p / sp
        covered = np.where(sigma > .8, coverage["lcc"],
                           np.where(sigma > .45, coverage["mcc"], coverage["hcc"])) > 0
        dew = delta <= 2
        ice = covered & (temp < 0) & (vapour >= ice_saturation)
        extra = covered & (rh >= 90)
        kind = np.select([dew, ice, extra], [1, 2, 3], 0)
        strength = np.select([dew, ice, extra],
                             [1 - np.clip(delta, 0, 2) / 2,
                              np.clip((vapour / ice_saturation - 1) / .2, 0, 1),
                              np.clip((rh - 90) / 10, 0, 1)], 0)
        good = valid & np.isfinite(vapour) & np.isfinite(height) & (height < 65472)
        # 11 bits of height (32 ft plus one; zero is unavailable), 2 of kind, 3 of intensity.
        altitude = np.where(good, np.rint(height / 32) + 1, 0).astype(np.uint16)
        packed = altitude | (kind.astype(np.uint16) << 11) | (np.rint(strength * 7).astype(np.uint16) << 13)
        # Signed temperature in tenths of °C, followed by RH in percent.
        # The profile word marks unavailable samples for both payloads.
        temperature = np.where(good, np.rint(temp * 10), 0).astype("<i2").view("<u2")
        humidity = np.where(good, np.rint(np.clip(rh, 0, 100)), 0).astype(np.uint8)
        thermodynamics = np.stack((temperature & 255, temperature >> 8, humidity), axis=-1).astype(np.uint8)
        wetness = np.maximum(rh / 90, np.where(temp < 0, vapour / ice_saturation, 0))
        return (np.where(good, packed, 0).astype("<u2"), thermodynamics,
                (height.copy(), p, np.where(good, wetness, np.nan)))

    surface_valid = np.isfinite(sp) & (sp > 0) & np.isfinite(surface_t)
    slices = [encode(sp, surface_t, saturation(surface_td - 273.15), surface_valid)]
    for level in levels:
        temp = pressure["t", level]
        q = pressure["q", level]
        above = surface_valid & (level <= sp) & np.isfinite(temp)
        vapour = level * np.where((q >= 0) & (q < 1), q, np.nan) / (.622 + .378 * q)
        # Hypsometric thickness relative to model ground, integrating available pressure levels.
        layer_m = (287.05 / 9.80665) * (previous_t + temp) / 2 * np.log(previous_pressure / level)
        height += np.where(above, layer_m * 3.280839895, 0)
        previous_pressure = np.where(above, level, previous_pressure)
        previous_t = np.where(above, temp, previous_t)
        slices.append(encode(level, temp, vapour, above))
    profiles, thermodynamics, moisture = zip(*slices)
    bases = middle_cloud_base(moisture, sp, coverage["mcc"])
    return np.stack(profiles), np.stack(thermodynamics), bases


def write_frame(client, run, step, scratch, out, visibility_available):
    path = scratch / "profile.grib2"
    surface_params = ("sp", "2t", "2d")
    request(client, run, step, surface_params, path)
    (x, y), surface = read_fields(path, run, step, surface_params)
    request(client, run, step, ("t", "q"), path, levtype="pl", levels=LEVELS)
    _, pressure = read_fields(path, run, step, ("t", "q"), LEVELS)
    levels = [level for level in LEVELS if all((param, level) in pressure for param in ("t", "q"))]
    if len(levels) != len(LEVELS):
        raise ValueError("Perfil IFS incompleto")
    axis = dict(x=x.tolist(), y=y.tolist())
    valid = (run + timedelta(hours=step)).isoformat()
    coverage = dict.fromkeys(("lcc", "mcc", "hcc"), np.nan)
    cloud_path = out / f"forecast_A_cloud_rgb_{step:03d}.json"
    if cloud_path.exists():
        cloud = json.loads(cloud_path.read_text())
        frame = cloud["frame"]
        if (datetime.fromisoformat(cloud["run_utc"]) == run
                and datetime.fromisoformat(frame["valid_utc"]) == datetime.fromisoformat(valid)
                and all(frame[key] == values for key, values in axis.items())):
            coverage = {key: np.asarray(frame[key], dtype=float) for key in coverage}
    packed, thermodynamics, bases = cloud_levels(surface, pressure, coverage, levels)
    import os
    shared = os.getenv("METEOFOX_V16D_SHARED")
    if shared and step <= 54:
        try:
            from scripts.convection26 import profile
            profile(shared, run, step, surface["sp", None], levels, packed, thermodynamics)
        except Exception as exc:
            print(f"V26 perfil +{step}: {exc}", flush=True)
    if not packed.any():
        raise ValueError("Perfil sem níveis válidos")
    frame = dict(step=step, resolution=.25, valid_utc=valid, **axis,
                 profile_format=1, levels=len(packed), profile=b64encode(packed.tobytes()).decode("ascii"),
                 thermodynamics=b64encode(thermodynamics.tobytes()).decode("ascii"))
    if bases.any():
        frame["middle_cloud_base"] = b64encode(bases.tobytes()).decode("ascii")
    low_bases = low_cloud_base(surface, coverage["lcc"])
    if low_bases.any():
        frame["low_cloud_base"] = b64encode(low_bases.tobytes()).decode("ascii")
    if visibility_available:
        try:
            request(client, run, step, ("vis",), path)
            _, visibility = read_fields(path, run, step, ("vis",))
            values = visibility["vis", None]
            frame["visibility"] = np.where(np.isfinite(values) & (values >= 0), np.round(values), None).tolist()
        except Exception as exc:
            print(f"Visibilidade IFS +{step}: {exc}", flush=True)
            visibility_available = False
    name = f"forecast_A_cloud_profile_{step:03d}.json"
    (out / name).write_text(json.dumps(dict(run_utc=run.isoformat(), frame=frame), separators=(",", ":")))
    return dict(step=step, valid_utc=valid, file=name), visibility_available


def main():
    from scripts.ifs_fields import Client

    run = datetime.fromisoformat(json.loads(Path("dados_meteofox_48h/ultimo_run.json").read_text())["run"])
    out = Path("MeteoFox_48h_" + run.strftime("%Y%m%d_%HUTC"))
    frames = []
    index = out / "forecast_A_cloud_profile_index.json"
    with TemporaryDirectory() as temp:
        scratch = Path(temp)
        def generate(step, visibility_available):
            folder = scratch / str(step)
            folder.mkdir()
            try:
                client = Client(source="ecmwf", model="ifs", resol="0p25")
                return write_frame(client, run, step, folder, out, visibility_available)
            except Exception as exc:
                print(f"Perfil +{step}: {exc}", flush=True)
                return None, visibility_available

        # Probe visibility once before the other requests. Each deadline can
        # complete independently, so an unavailable step cannot hide the rest.
        entry, visibility_available = generate(9, True)
        if entry:
            frames.append(entry)
        with ThreadPoolExecutor(max_workers=4) as pool:
            pending_steps = [pool.submit(generate, step, visibility_available) for step in range(12, 94, 3)]
            for task in as_completed(pending_steps):
                entry, _ = task.result()
                if entry:
                    frames.append(entry)
                pending = index.with_suffix(".tmp")
                pending.write_text(json.dumps(dict(run_utc=run.isoformat(),
                                                  frames=sorted(frames, key=lambda row: row["step"]))))
                pending.replace(index)


if __name__ == "__main__":
    main()
