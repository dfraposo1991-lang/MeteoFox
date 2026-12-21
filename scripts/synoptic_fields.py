"""Share the native 0.25° surface fields already acquired for the IFS map RUN."""
from pathlib import Path


def retrieve_surface(client, cycle, step, names, target, *, cache_root=Path('dados_meteofox_48h'), codec=None):
    """Copy matching native GRIB messages; retrieve exactly the fields still absent."""
    if codec is None:
        import eccodes as codec
    names = set(names)
    expected = (int(cycle.strftime('%Y%m%d')), cycle.hour * 100, step)
    cached = cache_root / cycle.strftime('run_%Y%m%d_%H') / f'step_{step:03d}_025.grib2'
    levels = {'tp': 'surface', 'sp': 'surface', 'msl': 'meanSea',
              '10u': 'heightAboveGround', '10v': 'heightAboveGround',
              '2t': 'heightAboveGround', '2d': 'heightAboveGround'}
    found = set()

    def copy(source, output, wanted):
        with source.open('rb') as stream:
            while (gid := codec.codes_grib_new_from_file(stream)) is not None:
                try:
                    name = codec.codes_get(gid, 'shortName')
                    if name not in wanted or name in found:
                        continue
                    keys = tuple(codec.codes_get(gid, k) for k in ('dataDate', 'dataTime', 'endStep'))
                    if (keys != expected or codec.codes_get(gid, 'typeOfLevel') != levels[name]
                            or any(abs(codec.codes_get(gid, k) - .25) > 1e-6 for k in
                                   ('iDirectionIncrementInDegrees', 'jDirectionIncrementInDegrees'))):
                        continue
                    if name == 'tp' and (codec.codes_get(gid, 'startStep') != 0 or codec.codes_get(gid, 'units') != 'm'):
                        continue
                    if name in ('10u', '10v', '2t', '2d') and codec.codes_get(gid, 'level') != (10 if name.startswith('10') else 2):
                        continue
                    codec.codes_write(gid, output)
                    found.add(name)
                finally:
                    codec.codes_release(gid)

    temporary = target.with_suffix('.part')
    missing_file = target.with_suffix('.missing.grib2')
    try:
        with temporary.open('wb') as output:
            if cached.is_file():
                copy(cached, output, names)
            missing = names - found
            if missing:
                print(f'Sinótica +{step:03d}h: reutilizar {sorted(found)}; obter apenas {sorted(missing)}', flush=True)
                client.retrieve(date=cycle.strftime('%Y%m%d'), time=cycle.hour, stream='oper', type='fc',
                                levtype='sfc', step=step, param=sorted(missing), target=str(missing_file))
                copy(missing_file, output, missing)
            else:
                print(f'Sinótica +{step:03d}h: reutilizar {sorted(found)}', flush=True)
            if found != names:
                raise ValueError(f'Campos sinóticos inválidos ou em falta: {sorted(names - found)}')
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)
        missing_file.unlink(missing_ok=True)
