#!/usr/bin/env python3
"""One-time owner-only preview backfill, after GCS cutover.
Read pinned originals, verify full SHA256, create only missing Firestore previews.
No record edits, original writes/deletes, public sharing, or GAS deployment.
"""
import argparse, datetime, importlib.util, io, json, os, pathlib, re, subprocess, tempfile, uuid
from collections import Counter

def load_migration():
    p=pathlib.Path(__file__).with_name("direct-gcs-migration.py")
    spec=importlib.util.spec_from_file_location("migration",p)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

M=load_migration()
MiB=1024**2
GIB=1024**3

def supported(mime):
    return mime.startswith(("image/","video/")) or mime=="application/pdf"

def preview_key(m):
    return M.sha(M.compact([m["id"],m["sha256"]]))

def preview_value(m,jpeg):
    M.need(6<=len(jpeg)<=48*1024 and jpeg.startswith(b"\xff\xd8\xff") and jpeg.endswith(b"\xff\xd9"),"INVALID_JPEG")
    h=jpeg.hex();k=preview_key(m)
    p={"schema":1,"originalId":m["id"],"originalSha":m["sha256"],"hex":h,"sha256":M.sha(h)}
    return {"kind":"preview","key":k,"text":M.compact(p)}

def valid_preview(row,m):
    if not row:return False
    try:
        v=row[1];p=json.loads(v["text"]);h=p["hex"];b=bytes.fromhex(h);schema=p["schema"]
        keys={"schema","originalId","originalSha","hex","sha256"}
        if schema==2:keys.add("mime")
        mime=p.get("mime","image/jpeg")
        return (v["kind"]=="preview" and v["key"]==preview_key(m) and set(p)==keys and schema in (1,2)
                and p["originalId"]==m["id"] and p["originalSha"]==m["sha256"] and h==b.hex()
                and p["sha256"]==M.sha(h) and 6<=len(b)<=(48 if schema==1 else 128)*1024
                and (mime=="image/jpeg" and b.startswith(b"\xff\xd8\xff") and b.endswith(b"\xff\xd9")
                     or schema==2 and mime=="image/png" and b.startswith(b"\x89PNG\r\n\x1a\n") and b[12:16]==b"IHDR"))
    except (ValueError,TypeError,KeyError,AttributeError):return False

def receipt(st,m):
    raw=m["raw"];k=raw["key"];spec={"key":k,"size":m["size"],"mime":m["mime"],"sha256":m["sha256"]}
    M.need(M.validkey(k) and raw["bytes"]==m["size"] and raw["sha256"]==m["sha256"],"NOT_GCS_ORIGINAL")
    rid="gcs-original-"+k;row=st.get(rid)
    if row:
        r=row[1];M.need(r["kind"]=="gcsVerifiedOriginal" and r["id"]==m["id"] and r["spec"]==spec,"RECEIPT_MISMATCH");o=r["object"]
    else:
        rid="gcs-proof-"+k;row=st.get(rid);M.need(row is not None,"MISSING_PROOF")
        r=row[1];e=r["entry"];s=r["state"]
        M.need(r["kind"]=="gcsProof" and e["id"]==m["id"] and all(e.get(x)==v for x,v in spec.items()) and s["phase"]=="ready" and s["key"]==k and s["offset"]==m["size"] and s["checkpoint"] is None,"RECEIPT_MISMATCH")
        o=s["object"]
    M.need(o["key"]==k and o["bytes"]==m["size"] and o["sha256"]==m["sha256"] and re.fullmatch(r"[0-9]+",o["generation"]) and re.fullmatch(r"[A-Za-z0-9+/]{6}==",o["crc32c"]),"RECEIPT_MISMATCH")
    return rid,row,spec,o

def reserve(st,cutover,media_id,media_row,n):
    month=datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m")
    id="gcs-usage-"+month;old=st.get(id)
    usage=json.loads(M.compact(old[1]["usage"])) if old else {"month":month,"counts":{}}
    M.need(usage["month"]==month and all(type(x) is int and x>=0 for x in usage["counts"].values()),"BUDGET_STATE")
    c=usage["counts"];c["serve"]=c.get("serve",0)+n
    M.need(sum(c.get(k,0) for k in ("serve","backup","verify"))<=12*GIB,"TRANSFER_BUDGET")
    st.commit([(id,old,{"kind":"gcsUsage","usage":usage,"reservation":str(uuid.uuid4())})],checks=[("gcs-cutover-receipt",cutover),(media_id,media_row)])

def black_image(image):
    # Nearly uniform near-black, not merely a dim image with visible detail.
    gray=image.convert("L")
    try:
        hist=gray.histogram();total=sum(hist)
        return total>0 and sum(hist[:19])*1000>=995*total
    finally:gray.close()

def black_preview(row,m):
    from PIL import Image
    if not valid_preview(row,m):return False
    with Image.open(io.BytesIO(bytes.fromhex(json.loads(row[1]["text"])["hex"]))) as im:
        return black_image(im)

def video_frame(path,work):
    from PIL import Image
    import imageio_ffmpeg
    # Try a frame just after the opening, then other points including zero.
    # A successful decoder exit alone is not evidence of a visible image.
    for at in (0.5,1.0,2.0,5.0,0.15,0.0,10.0):
        frame=work/"frame.png"
        frame.unlink(missing_ok=True)
        args=[imageio_ffmpeg.get_ffmpeg_exe(),"-nostdin","-v","error","-protocol_whitelist","file,pipe","-threads","2","-ss",str(at),"-i",str(path),"-map","0:v:0","-frames:v","1","-vf","scale=640:640:force_original_aspect_ratio=decrease","-threads","1","-y",str(frame)]
        r=subprocess.run(args,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=90)
        if r.returncode!=0 or not frame.is_file():continue
        with Image.open(frame) as src:
            if not black_image(src):return src.copy()
    raise M.Stop("NO_VISIBLE_VIDEO_FRAME")

def render(path,mime,work):
    from PIL import Image,ImageOps
    import pillow_heif, pymupdf, imageio_ffmpeg
    pillow_heif.register_heif_opener()
    Image.MAX_IMAGE_PIXELS=40_000_000
    if mime=="application/pdf":
        with pymupdf.open(str(path),filetype="pdf") as doc:
            M.need(not doc.needs_pass and doc.page_count>0,"PDF_UNAVAILABLE")
            page=doc[0];rect=page.rect
            M.need(rect.width>0 and rect.height>0,"PDF_UNAVAILABLE")
            scale=min(1.5,640/max(rect.width,rect.height))
            pix=page.get_pixmap(matrix=pymupdf.Matrix(scale,scale),colorspace=pymupdf.csRGB,alpha=False)
            image=Image.frombytes("RGB",(pix.width,pix.height),pix.samples)
    elif mime.startswith("video/"):
        image=video_frame(path,work)
    else:
        with Image.open(path) as src:
            M.need(src.width*src.height<=40_000_000,"IMAGE_TOO_LARGE")
            image=ImageOps.exif_transpose(src)
            image.load()
    try:
        image.thumbnail((640,640))
        if "A" in image.getbands() or image.mode=="P" and "transparency" in image.info:
            rgba=image.convert("RGBA");bg=Image.new("RGB",rgba.size,"white");bg.paste(rgba,mask=rgba.getchannel("A"));image=bg
        else:image=image.convert("RGB")
        for size in (640,480,320,240):
            image.thumbnail((size,size))
            for quality in (85,70,50,30):
                out=io.BytesIO();image.save(out,format="JPEG",quality=quality,optimize=True)
                data=out.getvalue()
                if len(data)<=48*1024:return data
        raise M.Stop("JPEG_SIZE_LIMIT")
    finally:image.close()

def save_missing(st,cutover,media_id,media_row,rid,proof_row,m,jpeg,replace_black=None):
    key="preview-"+preview_key(m)
    existing=st.get(key)
    if existing and (replace_black is None or existing!=replace_black):
        return "existing" if valid_preview(existing,m) else "invalid_existing"
    if replace_black is not None:
        M.need(m["mime"].startswith("video/") and existing==replace_black and black_preview(existing,m),"PREVIEW_CHANGED")
        from PIL import Image
        with Image.open(io.BytesIO(jpeg)) as im:M.need(not black_image(im),"NO_VISIBLE_VIDEO_FRAME")
    value=preview_value(m,jpeg)
    try:st.commit([(key,existing,value)],checks=[("gcs-cutover-receipt",cutover),(media_id,media_row),(rid,proof_row)])
    except M.Stop:
        actual=st.get(key)
        if valid_preview(actual,m) and (replace_black is None or not black_preview(actual,m)):return "existing"
        raise
    M.need(valid_preview(st.get(key),m),"PREVIEW_WRITE_UNVERIFIED")
    return "repaired" if replace_black is not None else "created"

def run(repair_black=False):
    api=M.API();M.preflight(api);st=M.locate(api)
    cutover=st.get("gcs-cutover-receipt")
    M.need(cutover and cutover[1]["kind"]=="gcsCutoverReceipt" and cutover[1]["config"]=={"bucket":M.BUCKET,"signer":M.SIGNER},"CUTOVER_NOT_CONFIRMED")
    rows=st.inventory_rows();head=rows.pop("head",None)
    M.need(head and head[1]["format"]=="native-v3" and head[1]["mediaCount"]==len(rows) and head[1]["mediaBytes"]==sum(r[1]["value"]["size"] for r in rows.values()) and head[1]["generation"]>=cutover[1]["generation"],"INVENTORY_MISMATCH")
    # All live refs must be on GCS; don't read Drive or a different namespace.
    M.need(all(M.validkey(r[1]["value"]["raw"]["key"]) for r in rows.values()),"LIVE_DRIVE_REFERENCE_PRESENT")
    counts=Counter();types=Counter();failures=Counter()
    print("THUMBNAIL_START: originals="+str(len(rows))+" mode="+("repair_black_video" if repair_black else "missing_only"),flush=True)
    for index,(id,row) in enumerate(rows.items(),1):
        m=row[1]["value"];mime=m["mime"]
        M.need(row[1]["kind"]=="media" and id=="m-"+m["id"] and M.validid(m["id"]) and type(m["size"]) is int and m["size"]>0 and re.fullmatch(r"[a-f0-9]{64}",m["sha256"]),"INVALID_MEDIA")
        if not supported(mime) or repair_black and not mime.startswith("video/"):counts["unsupported"]+=1;continue
        key="preview-"+preview_key(m)
        existing=st.get(key);replace_black=None
        if existing:
            if not valid_preview(existing,m):counts["invalid_existing"]+=1;continue
            if repair_black and black_preview(existing,m):
                replace_black=existing;counts["black_found"]+=1
                print("FILE "+str(index)+"/"+str(len(rows))+" BLACK_PREVIEW",flush=True)
            else:counts["existing"]+=1;continue
        try:
            rid,proof_row,spec,obj=receipt(st,m)
            M.need(m["size"]<=GIB,"FILE_TOO_LARGE")
            M.need(M.object_info(api,spec)==obj,"OBJECT_CHANGED")
            reserve(st,cutover,id,row,m["size"])
            with tempfile.TemporaryDirectory(prefix="nyanz-preview-") as tmp:
                work=pathlib.Path(tmp);path=work/"original"
                with path.open("wb") as f:
                    M.stream_hash(api,"https://storage.googleapis.com/download/storage/v1/b/"+M.BUCKET+"/o/"+spec["key"],spec,f,params={"alt":"media","generation":obj["generation"]})
                jpeg=render(path,mime,work)
                status=save_missing(st,cutover,id,row,rid,proof_row,m,jpeg,replace_black=replace_black)
            counts[status]+=1
            if status=="created":types["pdf" if mime=="application/pdf" else "video" if mime.startswith("video/") else "image"]+=1
            print("FILE "+str(index)+"/"+str(len(rows))+" "+status,flush=True)
        except M.Stop as e:
            code=str(e)
            if code in ("TRANSFER_BUDGET","BUDGET_STATE") or code.startswith("FIRESTORE_HTTP_"):raise
            counts["failed"]+=1;failures[code]+=1
            print("FILE "+str(index)+"/"+str(len(rows))+" FAILED "+code,flush=True)
        except (OSError,ValueError,TypeError,RuntimeError,KeyError,subprocess.TimeoutExpired) as e:
            counts["failed"]+=1;failures["DECODE_OR_IO"]+=1
            print("FILE "+str(index)+"/"+str(len(rows))+" FAILED DECODE_OR_IO",flush=True)
    print(json.dumps({"originals":len(rows),"created":counts["created"],"black_found":counts["black_found"],"repaired":counts["repaired"],"existing":counts["existing"],"unsupported":counts["unsupported"],"invalid_existing":counts["invalid_existing"],"failed":counts["failed"],"created_types":dict(types),"failure_codes":dict(failures)},sort_keys=True),flush=True)
    print("THUMBNAILS_PARTIAL" if counts["failed"] or counts["invalid_existing"] else "THUMBNAILS_OK",flush=True)

if __name__=="__main__":
    os.umask(0o077)
    p=argparse.ArgumentParser();p.add_argument("--repair-black-videos",action="store_true");a=p.parse_args()
    try:run(a.repair_black_videos)
    except M.Stop as e:print("STOP: "+str(e),flush=True);raise SystemExit(1) from None
    except Exception:print("STOP: UNEXPECTED_RESPONSE_OR_ENVIRONMENT",flush=True);raise SystemExit(1) from None
