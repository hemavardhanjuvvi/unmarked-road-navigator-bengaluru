"""Download one area of Overture Maps (needs pyarrow). Run: python fetch_map.py segment|building|land_use DIR AREA"""
import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq, sys
from concurrent.futures import ThreadPoolExecutor
from areas import pick
LON,LAT,W,H,KX,KY=pick(sys.argv[3]); B=(LON-W/KX,LAT-H/KY,LON+W/KX,LAT+H/KY)
s3=fs.S3FileSystem(anonymous=True,region='us-west-2')
rel=sorted(x.base_name for x in s3.get_file_info(fs.FileSelector('overturemaps-us-west-2/release/')))[-1]; print(rel)
def go(theme,typ,cols):
    base=f'overturemaps-us-west-2/release/{rel}/theme={theme}/type={typ}/'
    files=[f.path for f in s3.get_file_info(fs.FileSelector(base))]; 
    def one(p):
        f=pq.ParquetFile(s3.open_input_file(p)); md=f.metadata; ix={md.schema.column(i).path:i for i in range(md.num_columns)}; rg=[]
        for g in range(md.num_row_groups):
            st=lambda c:md.row_group(g).column(ix['bbox.'+c]).statistics
            if st('xmin').min<B[2] and st('xmax').max>B[0] and st('ymin').min<B[3] and st('ymax').max>B[1]: rg.append(g)
        if not rg: return None
        t=f.read_row_groups(rg,columns=[c for c in cols if c in f.schema_arrow.names]); b=t['bbox']; q=lambda c:pc.struct_field(b,c)
        return t.filter(pc.and_(pc.and_(pc.less(q('xmin'),B[2]),pc.greater(q('xmax'),B[0])),pc.and_(pc.less(q('ymin'),B[3]),pc.greater(q('ymax'),B[1]))))
    with ThreadPoolExecutor(24) as ex: r=[t for t in ex.map(one,files) if t is not None and len(t)]
    import pyarrow as pa
    t=pa.concat_tables(r,promote_options='permissive'); pq.write_table(t,f'{sys.argv[2]}/{typ}.parquet'); print(typ,len(files),len(t))
go(*{'segment':('transportation','segment',['id','geometry','bbox','subtype','class','names','road_flags','rail_flags','sources']),'building':('buildings','building',['id','geometry','bbox','height','num_floors','names','class','sources']),'land_use':('base','land_use',['id','geometry','bbox','class','names'])}[sys.argv[1]])
