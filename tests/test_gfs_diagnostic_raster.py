import numpy as np
from scripts.gfs_diagnostic_raster import colour_indices, weights, SIZE
from meteofox_domains import axes

def test_bilinear_render_matches_analytic_field():
    x,y=axes()
    # Analytic affine field gives exact bilinear evaluation at every geographic pixel.
    field=np.broadcast_to((x+49)*1000,(len(y),len(x)))
    size=(421,357)
    out=colour_indices(field,[10000,30000,50000],3,size=size)
    lons=-49+(np.arange(size[0])+.5)*79/size[0]
    expected=np.searchsorted([10000,30000,50000],(lons+49)*1000,side='right')
    np.testing.assert_array_equal(out,np.broadcast_to(expected,out.shape))

def test_ceiling_masks_never_become_zero_or_fake_high_values():
    x,y=axes();clear=16777214;missing=16777215
    a=np.full((len(y),len(x)),clear,dtype=np.uint32)
    a[:,:159]=400;a[:,157]=missing
    size=(1000,500);out=colour_indices(a,[200,500,1000],4,clear=clear,missing=missing,size=size)
    assert np.all(out[:,:300]==1)
    assert np.all(out[:,800:]==4)
    assert set(np.unique(out))=={1,4}
    a[:]=clear
    assert np.all(colour_indices(a,[200,500,1000],4,clear=clear,missing=missing,size=size)==4)
    a[:]=0
    assert np.all(colour_indices(a,[200,500,1000],4,clear=clear,missing=missing,size=size)==0)

def test_scalar_interpolation_moves_class_boundary_between_native_cells():
    x,y=axes()
    a=np.zeros((len(y),len(x)),dtype=np.uint32);a[:,1:]=1000
    w,h=SIZE
    # True crossing at 0.8 of the first native interval, not 0.5 nearest-grid.
    out=colour_indices(a,[800],1)
    actual=np.flatnonzero(out[h//2]==1)[0]
    expected=(.8*.25)/79*w-.5
    assert abs(actual-expected)<=1
