from ctypes import CDLL, POINTER, byref, c_double, c_int, c_size_t, c_char_p, c_void_p
from ctypes.util import find_library
from pathlib import Path
from sys import argv
import numpy as np
from osgeo import gdal, osr

gdal.UseExceptions()
nc = CDLL(find_library("netcdf") or "libnetcdf.so")
nc.nc_strerror.restype = c_char_p
nc.nc_get_vara.argtypes = [c_int, c_int, POINTER(c_size_t), POINTER(c_size_t), c_void_p]
path = Path(argv[1])
handle = c_int()

def check(status):
    if status:
        raise RuntimeError(nc.nc_strerror(status).decode())

check(nc.nc_open(bytes(path), 0, byref(handle)))

def variable(name):
    result = c_int()
    check(nc.nc_inq_varid(handle, name.encode(), byref(result)))
    return result

def attribute(name, key, default=None):
    value = c_double()
    status = nc.nc_get_att_double(handle, variable(name), key.encode(), byref(value))
    if status == -43 and default is not None:
        return default
    check(status)
    return value.value

def read(name, offset, shape, dtype):
    result = np.empty(shape, dtype=dtype)
    sizes = c_size_t * len(shape)
    check(nc.nc_get_vara(handle, variable(name), sizes(*offset), sizes(*shape), result.ctypes.data))
    return result

projection = "mtg_geos_projection"
height = attribute(projection, "perspective_point_height")
major = attribute(projection, "semi_major_axis")
minor = attribute(projection, "semi_minor_axis")
lon0 = attribute(projection, "longitude_of_projection_origin")
source = osr.SpatialReference()
source.ImportFromProj4(f"+proj=geos +h={height} +a={major} +b={minor} +lon_0={lon0} +sweep=y +units=m +no_defs")
geo = osr.SpatialReference()
geo.ImportFromEPSG(4326)
web = osr.SpatialReference()
web.ImportFromEPSG(3857)
for crs in (geo, web, source):
    crs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)

def axis(name, sign):
    raw = read(name, (0,), (5568,), np.int16)
    return sign * height * (raw * attribute(name, "scale_factor") + attribute(name, "add_offset"))

x, y = axis("x", -1), axis("y", 1)
dx, dy = np.diff(x).mean(), np.diff(y).mean()
assert dx > 0 and dy > 0
assert np.max(abs(np.diff(x) - dx)) < 1e-5
assert np.max(abs(np.diff(y) - dy)) < 1e-5
west, south, east, north = -82, -82, 82, 82
width = height_px = 3072
window = (len(y), len(x))
cot_name = "retrieved_cloud_optical_thickness"
cot_raw = read(cot_name, (0,0,0), (*window,1), np.int16)
top_name = "retrieved_cloud_top_height"
top_raw = read(top_name, (0,0), window, np.uint16)

def decode(name, raw, low, high, logarithmic=False):
    valid = (raw >= low) & (raw <= high) & (raw != attribute(name, "_FillValue"))
    values = raw.astype(np.float64) * attribute(name, "scale_factor") + attribute(name, "add_offset", 0)
    if logarithmic:
        values = np.power(10, values)
    return np.where(valid, values, -9999).astype(np.float32)

bands = [
    ("Espessura ótica a 0,55 µm — camada superior/única", "1", decode(cot_name, cot_raw[:,:,0], -20000,30000,True)),
    ("Altura do topo da nuvem", "m", decode(top_name, top_raw, 0,20000)),
]
native = gdal.GetDriverByName("MEM").Create("", window[1], window[0], len(bands), gdal.GDT_Float32)
native.SetGeoTransform((x[0]-dx/2,dx,0,y[-1]+dy/2,0,-dy))
native.SetProjection(source.ExportToWkt())
for b,(description,units,data) in enumerate(bands, 1):
    band=native.GetRasterBand(b)
    band.SetDescription(description)
    band.SetUnitType(units)
    band.SetNoDataValue(-9999)
    band.WriteArray(data[::-1])
del bands, data, cot_raw, top_raw
check(nc.nc_close(handle))

to_web=osr.CoordinateTransformation(geo,web)
left,bottom,_=to_web.TransformPoint(west,south)
right,top,_=to_web.TransformPoint(east,north)
warped=gdal.Warp("",native,format="MEM",dstSRS=web.ExportToWkt(),
 outputBounds=(left,bottom,right,top),width=width,height=height_px,resampleAlg="near",errorThreshold=0,dstNodata=-9999)
cot,top_height=warped.ReadAsArray()
valid=(cot>0)&(top_height>=0)
if not valid.any():
    raise ValueError("OCA sem estimativas válidas no disco")
rgba=np.zeros((4,*valid.shape),dtype=np.uint8)
for mask,color in [
    (valid&(top_height<2000),(255,214,78)),
    (valid&(top_height>=2000)&(top_height<6000),(255,174,230)),
    (valid&(top_height>=6000),(255,248,223)),
]:
    rgba[:3,mask]=np.asarray(color)[:,None]
rgba[3,valid]=np.round(48+192*(1-np.exp(-cot[valid]/6))).astype(np.uint8)

# Thin high clouds need a neutral white tint and enough alpha to stay white
# over dark basemaps. Fade the correction away as optical thickness increases.
high=valid&(top_height>=6000)
tau=cot[high]
thinness=np.exp(-tau/3)
warm_white=np.array([255,248,223])[:,None]
rgba[:3,high]=np.rint(warm_white+(255-warm_white)*thinness).astype(np.uint8)
base_alpha=48+192*(1-np.exp(-tau/6))
thin_lift=92*thinness*tau/(tau+.08)
rgba[3,high]=np.rint(base_alpha+thin_lift).astype(np.uint8)
image=gdal.GetDriverByName("MEM").Create("",width,height_px,4,gdal.GDT_Byte)
for i,interpretation in enumerate((gdal.GCI_RedBand,gdal.GCI_GreenBand,gdal.GCI_BlueBand,gdal.GCI_AlphaBand),1):
    band=image.GetRasterBand(i)
    band.SetColorInterpretation(interpretation)
    band.WriteArray(rgba[i-1])
gdal.Translate(argv[2],image,format="WEBP",creationOptions=["LOSSLESS=TRUE"])
