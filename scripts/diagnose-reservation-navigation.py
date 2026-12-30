#!/usr/bin/env python3
"""Read-only live appointment navigation diagnosis. No raw HTML or secrets printed."""
import datetime as dt, getpass, html, json, re, sys
import urllib.request as rq, urllib.parse as up, http.cookiejar
from html.parser import HTMLParser

class Node:
    def __init__(self, tag="", attrs=(), parent=None):
        self.tag=tag; self.a=dict(attrs); self.parent=parent; self.children=[]
    def walk(self, tags=None):
        for c in self.children:
            if isinstance(c, Node):
                if tags is None or c.tag in tags: yield c
                yield from c.walk(tags)
    def text(self):
        return "".join(c if isinstance(c,str) else (" " if c.tag in ("script","style") else c.text()) for c in self.children)
    def ancestor(self, tag):
        p=self.parent
        while p and p.tag!=tag: p=p.parent
        return p
class DOM(HTMLParser):
    void=set("area base br col embed hr img input link meta param source track wbr".split())
    def __init__(self,s):
        super().__init__(convert_charrefs=True);self.root=Node();self.cur=self.root;self.feed(s)
    def handle_starttag(self,t,a):
        if t in ("td","th"):
            if self.cur.tag in ("td","th"): self.cur=self.cur.parent
        if t=="tr" and self.cur.tag=="tr": self.cur=self.cur.parent
        n=Node(t,a,self.cur);self.cur.children.append(n)
        if t not in self.void:self.cur=n
    def handle_endtag(self,t):
        n=self.cur
        while n.parent and n.tag!=t:n=n.parent
        if n.tag==t and n.parent:self.cur=n.parent
    def handle_startendtag(self,t,a):
        self.handle_starttag(t,a)
        if t not in self.void:self.handle_endtag(t)
    def handle_data(self,s):self.cur.children.append(s)

def norm(s):return re.sub(r"\s+","",s).replace("（","(").replace("）",")")
def safe_name(s):return s if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_.:-]{0,39}",s or "") else "?"
def route(s,base):
    try:
        u=up.urlsplit(up.urljoin(base,s or base)); b=up.urlsplit(base)
        if u.scheme!="https" or u.netloc!=b.netloc or u.path!=b.path:return {"other":True}
        q=up.parse_qs(u.query,keep_blank_values=True)
        return {"keys":[safe_name(k) for k in q], "P":q.get("P",["?"])[0] if re.fullmatch(r"\d{1,3}",q.get("P",[""])[0]) else None}
    except Exception:return {"other":True}
def handler(s,base):
    s=(s or "").strip()
    literal=re.fullmatch(r"(?:return\s+)?(?:window\.)?location(?:\.href)?\s*=\s*(['\"])(.*?)\1\s*;?(?:\s*return\s+false;?)?",s)
    if literal:return {"kind":"location","route":route(literal[2],base)}
    m=re.match(r"(?:javascript:\s*)?(?:return\s+)?([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\((.*?)\)",s,re.S)
    if m:
        args=m[2].split(",") if m[2].strip() else []
        return {"kind":"call","name":safe_name(m[1]),"args":["string" if a.strip().startswith(("'",'"')) else "number" if re.fullmatch(r"-?\d+",a.strip()) else "expression" for a in args]}
    return {"kind":"other"} if s else None
def shape(n,base):
    a=n.a; f=n.ancestor("form")
    out={"tag":n.tag,"attributes":[safe_name(k) for k in a],"type":safe_name(a.get("type",""))}
    if a.get("href"):
        out["href"]=handler(a["href"],base) if a["href"].lower().startswith("javascript:") else route(a["href"],base)
    if a.get("onclick"):out["onclick"]=handler(a["onclick"],base)
    if f:
        out["form"]={"method":f.a.get("method","get").lower() if f.a.get("method","get").lower() in ("get","post") else "other","action":route(f.a.get("action"),base),"fields":[{"name":safe_name(x.a.get("name","")),"type":safe_name(x.a.get("type",x.tag)),"P":x.a.get("value") if x.a.get("name")=="P" and re.fullmatch(r"\d{1,3}",x.a.get("value","")) else None} for x in list(f.walk({"input","button","select","textarea"}))[:40]]}
    return out

def main():
    clinic=input("病院 1=行徳 / 2=新鎌ヶ谷 [1]: ").strip() or "1"
    if clinic not in ("1","2"):raise ValueError("CLINIC")
    base="https://www.wizoo.co.jp/"+("yoyaku/" if clinic=="1" else "yoyaku_shinkamagaya/")+"index.cgi"
    today=dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date()
    # Preserve the original mobile terminal prompt order. Blank answers
    # automatically select a future available slot; no dates needed.
    input("希望日：自動検索（Enter）: ")
    input("希望時刻：自動検索（Enter）: ")
    first_day=today+dt.timedelta(days=1)
    time=""
    c=getpass.getpass("カルテ番号（非表示）: ");pw=getpass.getpass("電話番号下4桁（非表示）: ")
    if not re.fullmatch(r"\d{6}",c) or not re.fullmatch(r"\d{4}",pw):raise ValueError("CREDENTIAL_FORMAT")
    class NoRedirect(rq.HTTPRedirectHandler):
        def redirect_request(self,*a,**k):return None
    opener=rq.build_opener(rq.HTTPCookieProcessor(http.cookiejar.CookieJar()),NoRedirect())
    def request(url,data=None):
        b=up.urlsplit(base);u=up.urlsplit(url)
        if (u.scheme,u.netloc,u.path)!=(b.scheme,b.netloc,b.path):raise ValueError("HOST")
        req=rq.Request(url,data=data,headers={"Accept":"text/html","User-Agent":"Mozilla/5.0"})
        with opener.open(req,timeout=25) as response:
            raw=response.read(2000001)
            if len(raw)>2000000:raise ValueError("SIZE")
            charset=response.headers.get_content_charset()
        if not charset:
            m=re.search(br"charset\s*=\s*['\"]?([A-Za-z0-9_-]+)",raw[:8000],re.I)
            charset=m[1].decode("ascii") if m else None
        for enc in (charset,"utf-8","cp932"):
            if not enc:continue
            try:return raw.decode(enc)
            except (UnicodeError,LookupError):pass
        raise ValueError("ENCODING")
    page=DOM(request(base)).root
    sessions={x.a.get("value","") for x in page.walk({"input"}) if x.a.get("name")=="S"}-{""}
    if len(sessions)!=1:raise ValueError("SESSION")
    session=sessions.pop()
    request(base,up.urlencode({"C":c,"PW":pw,"P":"11","S":session}).encode())
    first_week=first_day-dt.timedelta(days=(first_day.weekday()+1)%7)
    reports=[];targets=[];root=None;d=first_day;checked=[]
    for w in range(5):
        week=first_week+dt.timedelta(days=7*w)
        url=base+"?"+up.urlencode({"C":c,"P":"40","VD":f"{week.year}-{week.month}-{week.day}","A":"24","D":"1","S":session})
        root=DOM(request(url)).root
        expected=[f"{(week+dt.timedelta(days=i)).month}/{(week+dt.timedelta(days=i)).day}({ch})" for i,ch in enumerate("日月火水木金土")]
        checked.append(str(week))
        candidates=[]
        for table in root.walk({"table"}):
            rows=[]
            for tr in table.walk({"tr"}):
                if tr.ancestor("table") is not table:continue
                rows.append([z for z in tr.walk({"td","th"}) if z.ancestor("tr") is tr])
            header=next((i for i,cs in enumerate(rows) if len(cs)==8 and all(norm(z.text())==v for z,v in zip(cs[1:],expected))),None)
            if header is None:continue
            reports.append({"week":str(week),"rows":len(rows),"headerCells":len(rows[header]),"nested":table.ancestor("table") is not None})
            for cells in rows[header+1:]:
                if len(cells)!=8:continue
                m=re.fullmatch(r"(\d{1,2}):(\d{2})",norm(cells[0].text()))
                if not m:continue
                t=f"{int(m[1]):02d}:{m[2]}"
                for i,cell in enumerate(cells[1:]):
                    day=week+dt.timedelta(days=i)
                    if day<first_day:continue
                    marks=[norm(cell.text())]+[norm(z.a.get("value","") or z.a.get("alt","") or "") for z in cell.walk({"input","img","button"})]
                    if not any(v in ("○","〇") for v in marks):continue
                    candidates.append((day,t,cell))
        if candidates:
            d,t,cell=sorted(candidates,key=lambda z:(z[0],z[1]))[0]
            targets=[(t,cell)]
            break
    print("DIAG_BEGIN")
    print(json.dumps({"clinic":clinic,"date":str(d),"requestedTime":time or None,"checkedWeeks":checked,"matchedTables":reports,"availableTargets":len(targets)},ensure_ascii=False))
    for t,cell in targets[:2]:
        controls=[x for x in cell.walk({"a","button","input","img","span","div"}) if x.tag in ("a","button","input","img") or x.a.get("onclick")]
        print(json.dumps({"time":t,"cell":shape(cell,base),"controls":[shape(x,base) for x in controls[:10]]},ensure_ascii=False))
    if not targets:
        controls=[x for x in root.walk({"a","button","input"}) if norm(x.text() or x.a.get("value","")) in ("○","〇")]
        print(json.dumps({"fallbackCircleControls":[shape(x,base) for x in controls[:3]],"tables":sum(1 for _ in root.walk({"table"}))},ensure_ascii=False))
    # Only follow a uniquely identified direct, same-endpoint GET anchor.
    # Never execute a handler, submit a form, or navigate beyond the pet screen.
    if len(targets)==1:
        t,cell=targets[0];links=[x for x in cell.walk({"a"}) if norm(x.text()) in ("○","〇") and not x.a.get("download") and not x.a.get("target")]
        if len(links)==1:
            href=up.urljoin(base,links[0].a.get("href",""));u=up.urlsplit(href);q=up.parse_qs(u.query,keep_blank_values=True);b=up.urlsplit(base)
            def date_match(v):
                m=re.fullmatch(r"(\d{4})[-/](\d{1,2})[-/](\d{1,2})",v) or re.fullmatch(r"(\d{4})(\d{2})(\d{2})",v)
                return bool(m and f"{m[1]}-{int(m[2]):02d}-{int(m[3]):02d}"==str(d))
            def time_match(v):
                m=re.fullmatch(r"(\d{1,2}):(\d{2})",v) or re.fullmatch(r"(\d{1,2})(\d{2})",v)
                return bool(m and f"{int(m[1]):02d}:{m[2]}"==t)
            ad=q.get("AD",[""])[0];at=q.get("AT",[""])[0]
            exact_p50=set(q)=={"A","AD","AT","C","D","P","S"} and q.get("P")==["50"] and q.get("A")==["24"] and q.get("D")==["1"] and date_match(ad) and time_match(at)
            print(json.dumps({"slotRoute":route(href,base),"dateMatches":date_match(ad),"timeMatches":time_match(at),"dateFormatLength":len(ad),"timeFormatLength":len(at),"verifiedP50":exact_p50},ensure_ascii=False))
            if (u.scheme,u.netloc,u.path)==(b.scheme,b.netloc,b.path) and all(len(v)==1 for v in q.values()) and q.get("C")==[c] and q.get("S")==[session] and exact_p50 and not u.fragment:
                pet=DOM(request(href)).root;pt=norm(pet.text())
                found="ペットを選択してください" in pt and "来院理由を選択してください" not in pt
                print(json.dumps({"petPage":found,"datePresent":f"{d.year}/{d.month}/{d.day}" in pt,"timePresent":t in pt,"controls":[{"label":norm(x.text() or x.a.get("value","")),**shape(x,base)} for x in pet.walk({"a","button","input"}) if norm(x.text() or x.a.get("value","")) in ("ミャー","みゃー","こし")] if found else []},ensure_ascii=False))
    print("DIAG_END")
if __name__=="__main__":
    try:main()
    except (Exception,KeyboardInterrupt) as e:
        # Never print a request URL or an exception containing credentials.
        print("DIAG_ERROR:",type(e).__name__,str(e) if isinstance(e,ValueError) and re.fullmatch(r"[A-Z_]+",str(e)) else "")
        sys.exit(1)
