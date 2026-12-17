"""Generate only public weather and satellite products. No credentials needed."""
import datetime as dt, json, math, os, pathlib, re, tempfile, xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo
import requests
UTC=dt.timezone.utc; TZ=ZoneInfo('America/Sao_Paulo'); now=dt.datetime.now(UTC)
OUT=pathlib.Path(os.environ.get('OTG_OUTPUT','live-output')); OUT.mkdir(parents=True,exist_ok=True)
CFG=json.loads((pathlib.Path(__file__).resolve().parents[1]/'data/site.json').read_text()); LAT=float(CFG['dashboard']['latitude']); LON=float(CFG['dashboard']['longitude'])
S=requests.Session(); S.headers['User-Agent']='OTG-public-dashboard/1.0 (monolipo.github.io)'
def dump(name,obj):
    temp=OUT/(name+'.tmp'); temp.write_text(json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False)+'\n'); temp.replace(OUT/name)
def number(v):
    try:
        v=float(v); return v if math.isfinite(v) else None
    except (ValueError,TypeError):return None
STATIONS = {'A609':'Resende', 'A529':'Passa Quatro', 'A769':'Cachoeira Paulista'}
def parse_inmet(data, code):
    rows={}
    def val(item,key,lo,hi,scale=1):
        raw=item.get(key)
        v=number(str(raw).replace(',', '.')) if raw is not None else None
        return v*scale if v is not None and lo<=v<=hi else None
    for item in data:
        if not isinstance(item,dict) or str(item.get('CD_ESTACAO','')).upper()!=code:continue
        date=str(item.get('DT_MEDICAO','')); hour=str(item.get('HR_MEDICAO','')).replace(' UTC','').replace(':','').strip().zfill(4)
        try:when=dt.datetime.strptime(date+' '+hour,'%Y-%m-%d %H%M').replace(tzinfo=UTC)
        except ValueError:continue
        if when>now or when<now-dt.timedelta(hours=72):continue
        row={'time':when.isoformat(),'temperature':val(item,'TEM_INS',-70,65),'dewpoint':val(item,'PTO_INS',-85,65),'humidity':val(item,'UMD_INS',0,100),'wind':val(item,'VEN_VEL',0,100,3.6),'gust':val(item,'VEN_RAJ',0,150,3.6),'direction':val(item,'VEN_DIR',0,360),'pressure':val(item,'PRE_INS',400,1100),'precipitation':val(item,'CHUVA',0,500),'radiation':val(item,'RAD_GLO',0,6000,1/3.6)}
        if any(v is not None for k,v in row.items() if k!='time'):rows[row['time']]=row
    return sorted(rows.values(),key=lambda r:r['time'])
def stations():
    ok=0
    for code,name in STATIONS.items():
        try:
            start=(now-dt.timedelta(days=3)).date().isoformat(); end=now.date().isoformat()
            r=S.get(f'https://api.inmet.gov.br/estacao/{start}/{end}/{code}',timeout=30);r.raise_for_status()
            data=r.json(); rows=parse_inmet(data,code) if isinstance(data,list) else []
            if not rows:raise ValueError('No valid public records')
            dump('station-'+code+'.json',{'station':code,'name':name,'updated':now.isoformat(),'observations':rows});ok+=1
            print(code,'OK',len(rows))
        except Exception as exc:print(f'::warning::Station {code} unavailable: {type(exc).__name__}')
    if not ok:raise ValueError('No public INMET station available')
def astro():
    import ephem
    obs=ephem.Observer();obs.lat=str(LAT);obs.lon=str(LON);obs.elevation=float(CFG['dashboard'].get('elevation',510));obs.pressure=0;obs.horizon='-0:34'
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
    dump('astro.json',{'updated':now.isoformat(),'latitude':LAT,'longitude':LON,'elevation':obs.elevation,'days':out})
def satellite_marker_options():
    d=CFG['dashboard']
    def color(key, default):
        v=str(d.get(key,default))
        return v.lower() if re.fullmatch(r'#[0-9a-fA-F]{6}',v) else default
    try:size=min(80,max(8,int(d.get('satelliteLabelSize',10))))
    except (ValueError,TypeError,OverflowError):size=10
    text=d.get('satelliteLabelText','OTG')
    if text is None:text='OTG'
    text=re.sub(r'[\x00-\x1f\x7f]',' ',str(text))[:80]
    font=d.get('satelliteLabelFont','original')
    if font not in ('original','sans','sans-bold','serif','mono'):font='original'
    return {'marker_color':color('satelliteMarkerColor','#ff2929'),'label_show':d.get('satelliteLabelShow') is not False,'label_text':text,'label_color':color('satelliteLabelColor','#ff5757'),'label_font':font,'label_size':size}

def satellite_label_font(opts):
    from PIL import ImageFont
    family,size=opts['label_font'],opts['label_size']
    if family=='original':
        if size==10:return None
        return ImageFont.load_default(size=size)
    name={'sans':'DejaVuSans.ttf','sans-bold':'DejaVuSans-Bold.ttf','serif':'DejaVuSerif.ttf','mono':'DejaVuSansMono.ttf'}[family]
    for path in (name,'/usr/share/fonts/truetype/dejavu/'+name):
        try:return ImageFont.truetype(path,size)
        except OSError:pass
    print(f'::warning::Font {name} unavailable, using Pillow default')
    return ImageFont.load_default(size=size)

def draw_satellite_marker(draw,cx,cy,opts,font):
    draw.ellipse((cx-6,cy-6,cx+6,cy+6),fill=opts['marker_color'],outline='white',width=1)
    if opts['label_show'] and opts['label_text']:
        if font is None:
            draw.text((cx+10,cy-7),opts['label_text'],fill=opts['label_color'],stroke_width=1,stroke_fill='black')
        else:
            draw.text((cx+10,cy-7),opts['label_text'],font=font,fill=opts['label_color'],stroke_width=1,stroke_fill='black')

def satellite_options():
    d=CFG['dashboard']
    def integer(key, default, lo, hi):
        try:return min(hi,max(lo,int(d.get(key,default))))
        except (ValueError,TypeError,OverflowError):return default
    color=str(d.get('satelliteBorderColor','#ffff00'))
    if not re.fullmatch(r'#[0-9a-fA-F]{6}',color):color='#ffff00'
    return {'minutes':integer('satelliteMinutes',60,10,180),'diameter_km':integer('satelliteDiameterKm',0,0,5000),'borders':d.get('satelliteBorders') is True,'border_color':color,'frame_ms':integer('satelliteFrameMs',450,100,3000)}

def scene_start(key):
    m=re.search(r'_s(\d{13})\d*_',key)
    if not m:raise ValueError('Unrecognized GOES scene time')
    return dt.datetime.strptime(m.group(1),'%Y%j%H%M%S').replace(tzinfo=UTC)

def satellite_grid(w,h,diameter, np, CRS, Transformer):
    if not diameter:
        lon_extent,lat_extent=5.5,3.5
        xx,yy=np.meshgrid(np.linspace(LON-lon_extent,LON+lon_extent,w),np.linspace(LAT+lat_extent,LAT-lat_extent,h))
        def project(lon,lat):return (np.asarray(lon)-LON+lon_extent)/(2*lon_extent)*(w-1),(LAT+lat_extent-np.asarray(lat))/(2*lat_extent)*(h-1)
        return xx,yy,project
    # Local azimuthal equidistant projection. Diameter = horizontal ground distance through centre.
    local=CRS.from_proj4(f'+proj=aeqd +lat_0={LAT} +lon_0={LON} +datum=WGS84 +units=m +no_defs')
    forward=Transformer.from_crs('EPSG:4326',local,always_xy=True);inverse=Transformer.from_crs(local,'EPSG:4326',always_xy=True)
    dx=diameter*500.0;dy=dx*(h-1)/(w-1)
    x,y=np.meshgrid(np.linspace(-dx,dx,w),np.linspace(dy,-dy,h));xx,yy=inverse.transform(x,y)
    def project(lon,lat):
        a,b=forward.transform(lon,lat);return (np.asarray(a)+dx)/(2*dx)*(w-1),(dy-np.asarray(b))/(2*dy)*(h-1)
    return xx,yy,project

def state_border_overlay(w,h,project,color,np,Image,ImageDraw):
    # Official simplified state polygons. Fail explicitly rather than invent boundaries.
    r=S.get('https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR',params={'formato':'application/vnd.geo+json','qualidade':'intermediaria','intrarregiao':'UF'},timeout=45);r.raise_for_status();data=r.json()
    features=data.get('features',[])
    if len(features)<27:raise ValueError('IBGE state boundaries incomplete')
    overlay=Image.new('RGBA',(w,h));draw=ImageDraw.Draw(overlay)
    for feature in features:
        geom=feature.get('geometry') or {};coords=geom.get('coordinates',[])
        polys=[coords] if geom.get('type')=='Polygon' else coords if geom.get('type')=='MultiPolygon' else []
        for polygon in polys:
            for ring in polygon:
                if len(ring)<2:continue
                arr=np.asarray(ring,dtype=float);px,py=project(arr[:,0],arr[:,1]);pts=[]
                for a,b in zip(px,py):
                    if math.isfinite(a) and math.isfinite(b):pts.append((float(a),float(b)))
                    else:
                        if len(pts)>1:draw.line(pts,fill=color,width=2)
                        pts=[]
                if len(pts)>1:draw.line(pts,fill=color,width=2)
    return overlay

def satellite():
    import numpy as np
    from PIL import Image, ImageDraw
    from netCDF4 import Dataset
    from pyproj import CRS, Transformer
    opts=satellite_options();bucket='https://noaa-goes19.s3.amazonaws.com'; keys=[]
    for offset in range(max(3,math.ceil(opts['minutes']/60)+2)):
        t=now-dt.timedelta(hours=offset);prefix=f'ABI-L2-CMIPF/{t:%Y}/{t:%j}/{t:%H}/OR_ABI-L2-CMIPF-M6C13'
        res=S.get(bucket,params={'list-type':'2','prefix':prefix},timeout=30);res.raise_for_status();root=ET.fromstring(res.content);keys.extend(x.text for x in root.findall('.//{*}Key') if x.text and x.text.endswith('.nc'))
    opts.update(satellite_marker_options());label_font=satellite_label_font(opts) if opts['label_show'] and opts['label_text'] else None
    keys=sorted(set(keys),key=scene_start);frames=[];times=[]
    if not keys:raise ValueError('No GOES-19 C13 scenes found')
    last=scene_start(keys[-1]); cutoff=last-dt.timedelta(minutes=opts['minutes'])
    # Nominal 10-minute cadence: 60 minutes = six scenes, with gaps preserved.
    keys=[key for key in keys if cutoff<scene_start(key)<=last][-math.ceil(opts['minutes']/10):]
    w,h=720,450;xx,yy,project=satellite_grid(w,h,opts['diameter_km'],np,CRS,Transformer)
    overlay=None
    if opts['borders']:
        try:overlay=state_border_overlay(w,h,project,opts['border_color'],np,Image,ImageDraw)
        except Exception as exc:print(f'::warning::IBGE boundaries unavailable: {exc}')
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
            if overlay is not None:im.paste(overlay,(0,0),overlay)
            draw=ImageDraw.Draw(im);cx,cy=(w-1)/2,(h-1)/2;draw_satellite_marker(draw,cx,cy,opts,label_font)
            draw.rectangle((0,0,w,26),fill='#071321');draw.text((9,7),f'GOES-19 | ABI C13 | {t:%d/%m/%Y %H:%M} UTC',fill='white');draw.rectangle((0,h-22,w,h),fill='#071321');draw.text((9,h-16),'NOAA/NODD | IR 10.3 um | norte para cima'+(f" | {opts['diameter_km']} km" if opts['diameter_km'] else '')+(' | limites IBGE' if overlay is not None else ''),fill='white');frames.append(im)
    temp=OUT/'goes.tmp.gif';frames[0].save(temp,save_all=True,append_images=frames[1:],duration=[opts['frame_ms']]*(len(frames)-1)+[2*opts['frame_ms']],loop=0,optimize=True);temp.replace(OUT/'goes.gif');dump('satellite.json',{'latest':times[-1],'frames':times,'latitude':LAT,'longitude':LON,'source':'NOAA/NODD GOES-19 ABI C13','settings':opts,'borders_rendered':overlay is not None,'generated':dt.datetime.now(UTC).isoformat()})
if __name__=='__main__':
    import sys
    failed=[]
    for fn in (stations,astro,satellite):
        try:fn();print(fn.__name__,'OK')
        except Exception as exc:failed.append(fn.__name__); print(f'::warning::{fn.__name__} unavailable: {type(exc).__name__}: {exc}')
    if len(failed)==3:sys.exit(1)
