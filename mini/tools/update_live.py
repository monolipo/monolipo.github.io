"""Generate only public weather and satellite products. No credentials needed."""
import datetime as dt, json, math, os, pathlib, re, tempfile, xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo
import requests
UTC=dt.timezone.utc; TZ=ZoneInfo('America/Sao_Paulo'); now=dt.datetime.now(UTC)
OUT=pathlib.Path(os.environ.get('MINI_OUTPUT','live-output')); OUT.mkdir(parents=True,exist_ok=True)
CFG=json.loads((pathlib.Path(__file__).resolve().parents[1]/'data/site.json').read_text()); LAT=float(CFG['dashboard']['latitude']); LON=float(CFG['dashboard']['longitude'])
S=requests.Session(); S.headers['User-Agent']='Miniobservatorio-INPE-public-dashboard/1.0 (monolipo.github.io)'
def dump(name,obj):
    temp=OUT/(name+'.tmp'); temp.write_text(json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False)+'\n'); temp.replace(OUT/name)
def number(v):
    try:
        v=float(v); return v if math.isfinite(v) else None
    except (ValueError,TypeError):return None
def metar():
    r=S.get('https://aviationweather.gov/api/data/metar',params={'ids':'SBSJ','format':'json','hours':48},timeout=45); r.raise_for_status()
    if r.status_code==204:raise ValueError('No METAR records')
    data=r.json(); rows={}
    for item in data:
        if item.get('icaoId')!='SBSJ':continue
        t=item.get('obsTime'); when=dt.datetime.fromtimestamp(t,UTC) if isinstance(t,(int,float)) else dt.datetime.fromisoformat(str(item.get('reportTime')).replace('Z','+00:00'))
        temp,dew=number(item.get('temp')),number(item.get('dewp')); rh=None if temp is None or dew is None else min(100,100*math.exp(17.625*dew/(243.04+dew)-17.625*temp/(243.04+temp)))
        def kt(k):v=number(item.get(k));return None if v is None else v*1.852
        # AWC altim is reported in hPa. It is an altimeter setting (QNH), not station pressure.
        clouds=[{'cover':str(c.get('cover','')),'base':number(c.get('base'))} for c in (item.get('clouds') or []) if isinstance(c,dict)]
        rows[when.isoformat()]={'time':when.isoformat(),'temperature':temp,'dewpoint':dew,'humidity':rh,'wind':kt('wspd'),'gust':kt('wgst'),'direction':number(item.get('wdir')),'pressure':number(item.get('altim')),'weather':str(item.get('wxString') or ''),'visibility':str(item.get('visib') or ''),'clouds':clouds,'raw':str(item.get('rawOb') or '')}
    if not rows:raise ValueError('No SBSJ observations')
    dump('metar.json',{'station':'SBSJ','updated':now.isoformat(),'observations':sorted(rows.values(),key=lambda r:r['time'])})
def astro():
    import ephem
    obs=ephem.Observer();obs.lat=str(LAT);obs.lon=str(LON);obs.elevation=620;obs.pressure=0;obs.horizon='-0:34'
    out=[]
    for offset in range(-1,3):
        date=now.astimezone(TZ).date()+dt.timedelta(days=offset); start=dt.datetime.combine(date,dt.time(),tzinfo=TZ); end=start+dt.timedelta(days=1)
        def event(body,method):
            obs.date=start.astimezone(UTC).replace(tzinfo=None)
            try:
                value=getattr(obs,method)(body).datetime().replace(tzinfo=UTC)
                return value.isoformat() if start<=value<end else None
            except (ephem.AlwaysUpError,ephem.NeverUpError):return None
        obs.date=(start+dt.timedelta(hours=12)).astimezone(UTC).replace(tzinfo=None); phase=float(ephem.Moon(obs).phase)
        out.append({'date':date.isoformat(),'sunrise':event(ephem.Sun(),'next_rising'),'sunset':event(ephem.Sun(),'next_setting'),'moonrise':event(ephem.Moon(),'next_rising'),'moonset':event(ephem.Moon(),'next_setting'),'moonPhase':phase})
    dump('astro.json',{'updated':now.isoformat(),'days':out})
def satellite():
    import numpy as np
    from PIL import Image, ImageDraw
    from netCDF4 import Dataset
    from pyproj import CRS, Transformer
    bucket='https://noaa-goes19.s3.amazonaws.com'; keys=[]
    for offset in range(3):
        t=now-dt.timedelta(hours=offset);prefix=f'ABI-L2-CMIPF/{t:%Y}/{t:%j}/{t:%H}/OR_ABI-L2-CMIPF-M6C13'
        res=S.get(bucket,params={'list-type':'2','prefix':prefix},timeout=30);res.raise_for_status();root=ET.fromstring(res.content);keys.extend(x.text for x in root.findall('.//{*}Key') if x.text and x.text.endswith('.nc'))
    keys=sorted(set(keys))[-6:];frames=[];times=[]
    if not keys:raise ValueError('No GOES-19 C13 scenes found')
    # Equirectangular target grid centred on Mini. Transform each pixel into GOES fixed grid.
    w,h=720,450; lon_extent=5.5; lat_extent=3.5
    lons=np.linspace(LON-lon_extent,LON+lon_extent,w);lats=np.linspace(LAT+lat_extent,LAT-lat_extent,h);xx,yy=np.meshgrid(lons,lats)
    for key in keys:
        with tempfile.TemporaryDirectory() as td:
            f=pathlib.Path(td)/'scene.nc'
            with S.get(bucket+'/'+key,stream=True,timeout=(15,120)) as res:
                res.raise_for_status()
                with f.open('wb') as out:
                    for chunk in res.iter_content(1024*1024):out.write(chunk)
            with Dataset(f) as ds:
                proj=ds.variables['goes_imager_projection'];height=float(proj.perspective_point_height)
                crs=CRS.from_proj4(f'+proj=geos +h={height} +lon_0={proj.longitude_of_projection_origin} +a={proj.semi_major_axis} +b={proj.semi_minor_axis} +sweep={proj.sweep_angle_axis} +units=m +no_defs')
                gx,gy=Transformer.from_crs('EPSG:4326',crs,always_xy=True).transform(xx,yy);gx/=height;gy/=height
                xs=np.asarray(ds.variables['x'][:]);ys=np.asarray(ds.variables['y'][:]);ix=np.rint((gx-xs[0])/(xs[1]-xs[0])).astype(int);iy=np.rint((gy-ys[0])/(ys[1]-ys[0])).astype(int);valid=np.isfinite(gx)&np.isfinite(gy)&(ix>=0)&(ix<len(xs))&(iy>=0)&(iy<len(ys));ix=np.clip(ix,0,len(xs)-1);iy=np.clip(iy,0,len(ys)-1)
                x0,x1=int(ix.min()),int(ix.max())+1;y0,y1=int(iy.min()),int(iy.max())+1;cm=ds.variables['CMI'][y0:y1,x0:x1];a=np.ma.filled(cm,np.nan)[iy-y0,ix-x0];a=np.where(valid,a,np.nan)
                # Cold cloud tops appear bright. Values are brightness temperature, not air temperature.
                pix=np.nan_to_num(np.clip((310-a)/125*255,0,255),nan=0).astype('uint8');im=Image.fromarray(pix).convert('RGB');t=dt.datetime.fromisoformat(str(ds.time_coverage_start).replace('Z','+00:00'));times.append(t.isoformat())
            draw=ImageDraw.Draw(im);cx,cy=(w-1)/2,(h-1)/2;draw.ellipse((cx-6,cy-6,cx+6,cy+6),fill='#ff2929',outline='white',width=1);draw.text((cx+10,cy-7),'MINI',fill='#ff5757',stroke_width=1,stroke_fill='black')
            draw.rectangle((0,0,w,26),fill='#071321');draw.text((9,7),f'GOES-19 | ABI C13 | {t:%d/%m/%Y %H:%M} UTC',fill='white');draw.rectangle((0,h-22,w,h),fill='#071321');draw.text((9,h-16),'NOAA/NODD | infravermelho 10.3 um | norte para cima',fill='white');frames.append(im)
    temp=OUT/'goes.tmp.gif';frames[0].save(temp,save_all=True,append_images=frames[1:],duration=[450]*(len(frames)-1)+[900],loop=0,optimize=True);temp.replace(OUT/'goes.gif');dump('satellite.json',{'latest':times[-1],'frames':times,'latitude':LAT,'longitude':LON,'source':'NOAA/NODD GOES-19 ABI C13'})
if __name__=='__main__':
    import sys
    failed=[]
    for fn in (metar,astro,satellite):
        try:fn();print(fn.__name__,'OK')
        except Exception as exc:failed.append(fn.__name__); print(f'::warning::{fn.__name__} unavailable: {type(exc).__name__}: {exc}')
    if len(failed)==3:sys.exit(1)
