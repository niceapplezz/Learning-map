#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 learning-map-main 前端 + 全部 4 本书打包成单个自包含 HTML（离线、双击即开）。

策略：
- 内联全部 CSS / JS / data。
- 删除 4 个 @fontsource 字体 link（走系统字体回退）。
- 内置 primer.pdf -> base64（textbook.pdf 用），primer-pages.txt -> JS 字符串。
- .learning-books 下每本书：book.json（整份 data）、book.pdf（base64）、
  cover.jpg（data URI）、pages.json（页文本数组）全部内联进 window.__BOOKS。
- 按 location.search 的 ?book= 动态注入 window.studioLibrary，复刻 serve.py 的
  catalog(key) 行为（items=各 meta，active=命中的整份 data 或 null）。
- pdf.min.mjs / pdf.worker.min.mjs 去掉末尾 export{...} 变成普通模块脚本，
  自身把导出挂到 globalThis.pdfjsLib / globalThis.pdfjsWorker，pdfjs 走主线程
  fake worker，无需任何网络 / worker 文件。
"""
import base64, json, re, pathlib

FRONTEND = pathlib.Path(r"D:\deepseek\work\learning-map-main\frontend")
LIBRARY = pathlib.Path(r"D:\deepseek\work\learning-map-main\.learning-books")
OUT = pathlib.Path(r"D:\deepseek\work\learning-map-main\Learning-Map-单文件版.html")

def rd(rel):
    return (FRONTEND / rel).read_text(encoding="utf-8")

def rb(rel):
    return (FRONTEND / rel).read_bytes()

def esc_script(s):
    # 防止内联 JS 里的 </script> 提前闭合标签
    return s.replace("</script", "<\\/script")

def esc_style(s):
    return s.replace("</style", "<\\/style")

def js_string(s):
    return json.dumps(s, ensure_ascii=False).replace("</script", "<\\/script")

html = rd("index.html")

# 1) 内联 CSS；删字体 link
def _css(m):
    href = m.group(1).split("?")[0]
    return "<style>" + esc_style(rd(href)) + "</style>"
html = re.sub(r'<link rel="stylesheet" href="(css/[^"]+)"\s*/?>', _css, html)
html = re.sub(r'<link rel="stylesheet" href="node_modules/[^"]+"\s*/?>\s*', "", html)

# 2) reader.js / search.js / app.js 打补丁
reader = rd("js/reader.js")
old_reader = (
    " PDF=await import(base+'build/pdf.min.mjs')\n"
    " PDF.GlobalWorkerOptions.workerSrc=base+'build/pdf.worker.min.mjs'\n"
    " const options={cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',isEvalSupported:false}\n"
    " const task=PDF.getDocument({...options,...(file?{data:await file.arrayBuffer()}:{url})})"
)
new_reader = (
    " PDF=await __waitPdfjs()\n"
    " if(!PDF.GlobalWorkerOptions.workerSrc)PDF.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([''],{type:'text/javascript'}))\n"
    " const options={isEvalSupported:false}\n"
    " let __data\n"
    " if(file){__data=await file.arrayBuffer()}\n"
    " else if(url==='textbook.pdf'&&window.__PRIMER_PDF_B64){__data=__b64ToBytes(window.__PRIMER_PDF_B64)}\n"
    " else if(url){const __m=String(url).match(/\\/books\\/([0-9a-f]{64})\\/book\\.pdf/);if(__m&&window.__BOOKS&&window.__BOOKS[__m[1]]){__data=__b64ToBytes(window.__BOOKS[__m[1]].pdfB64)}}\n"
    " const task=PDF.getDocument({...options,...(__data?{data:__data}:{url})})"
)
assert reader.count(old_reader) == 1, "reader patch anchor not unique/found"
reader = reader.replace(old_reader, new_reader)

search = rd("js/search.js")
old_search = (
    " const response=await fetch(isPrimer?'primer-pages.txt':assetURL(bookId)+'pages.json')\n"
    " if(!response.ok)return null\n"
    " const pages=isPrimer?(await response.text()).split(/.*PDF [0-9]+ \\/ 746.*/).slice(1):await response.json()"
)
new_search = (
    " let pages\n"
    " if(isPrimer&&window.__PRIMER_PAGES_TXT){\n"
    "  pages=window.__PRIMER_PAGES_TXT.split(/.*PDF [0-9]+ \\/ 746.*/).slice(1)\n"
    " }else if(!isPrimer&&window.__BOOKS&&window.__BOOKS[bookId]&&window.__BOOKS[bookId].pages){\n"
    "  pages=window.__BOOKS[bookId].pages\n"
    " }else{\n"
    "  const response=await fetch(isPrimer?'primer-pages.txt':assetURL(bookId)+'pages.json')\n"
    "  if(!response.ok)return null\n"
    "  pages=isPrimer?(await response.text()).split(/.*PDF [0-9]+ \\/ 746.*/).slice(1):await response.json()\n"
    " }"
)
assert search.count(old_search) == 1, "search patch anchor not unique/found"
search = search.replace(old_search, new_search)

app = rd("js/app.js")
old_jacket = " const src=id==='primer'?cover:assetURL(id)+'cover.jpg'"
new_jacket = " const src=id==='primer'?cover:(window.__BOOKS&&window.__BOOKS[id]?window.__BOOKS[id].cover:assetURL(id)+'cover.jpg')"
assert app.count(old_jacket) == 1, "jacket patch anchor not unique/found"
app = app.replace(old_jacket, new_jacket)

patched = {"js/reader.js": reader, "js/search.js": search, "js/app.js": app}

# 3) 内联 JS
def _js(m):
    src = m.group(1).split("?")[0]
    code = patched.get(src, rd(src))
    return "<script>" + esc_script(code) + "</script>"
html = re.sub(r'<script src="([^"]+)"\s*></script>', _js, html)

# 4) pdfjs 主/worker 去 export 尾，变成普通脚本
main_code = rb("node_modules/pdfjs-dist/build/pdf.min.mjs").decode("utf-8")
worker_code = rb("node_modules/pdfjs-dist/build/pdf.worker.min.mjs").decode("utf-8")
i = main_code.rfind("export{")
j = worker_code.rfind("export{")
assert i > 0 and j > 0, "pdfjs export not found"
main_code = main_code[:i]
worker_code = worker_code[:j]

# 5) 数据
pdf_b64 = base64.b64encode(rb("primer.pdf")).decode("ascii")
pages_txt = rd("primer-pages.txt")

# 5b) 书包库三本书：整份 data + pdf base64 + 封面 data URI + 页文本数组
books_obj = {}
for d in sorted(LIBRARY.glob("*")):
    if not d.is_dir():
        continue
    bid = d.name
    data = json.loads((d / "book.json").read_text(encoding="utf-8"))
    book_pdf_b64 = base64.b64encode((d / "book.pdf").read_bytes()).decode("ascii")
    cover_b64 = base64.b64encode((d / "cover.jpg").read_bytes()).decode("ascii")
    pages = json.loads((d / "pages.json").read_text(encoding="utf-8"))
    books_obj[bid] = {
        "data": data,
        "pdfB64": book_pdf_b64,
        "cover": "data:image/jpeg;base64," + cover_b64,
        "pages": pages,
    }

books_js = js_string(books_obj)

big = (
    '<script>window.__BOOKS=' + books_js + ';'
    'window.studioLibrary=(function(){'
    'var items=[];'
    'for(var k in window.__BOOKS){items.push(window.__BOOKS[k].data.meta)}'
    'var sel=new URLSearchParams(location.search).get("book")||"";'
    'var active=window.__BOOKS[sel]?window.__BOOKS[sel].data:null;'
    'return {items:items,active:active};'
    '})();'
    'window.__b64ToBytes=function(b64){const bin=atob(b64);const u=new Uint8Array(bin.length);'
    'for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u;};'
    'window.__waitPdfjs=function(){return new Promise(function(res,rej){var t0=Date.now();'
    'function chk(){var P=globalThis.pdfjsLib,W=globalThis.pdfjsWorker;'
    'if(P&&W&&W.WorkerMessageHandler){res(P);return}'
    'if(Date.now()-t0>15000){rej(new Error("pdfjs load timeout"));return}'
    'setTimeout(chk,25)}chk()})};</script>\n'
    '<script type="module">' + esc_script(main_code) + '</script>\n'
    '<script type="module">' + esc_script(worker_code) + '</script>\n'
    '<script>window.__PRIMER_PAGES_TXT=' + js_string(pages_txt) + ';</script>\n'
    '<script>window.__PRIMER_PDF_B64=' + js_string(pdf_b64) + ';</script>'
)
assert html.count("<!--library-->") == 1, "library marker not found"
html = html.replace("<!--library-->", big)

# 6) 校验：不允许残留外部 link/script src
assert "href=\"node_modules/" not in html, "font link left"
assert "href=\"css/" not in html, "css link left"
assert "script src=" not in html, "script src left"
assert "<!--library-->" not in html

OUT.write_text(html, encoding="utf-8")
print("OUT", OUT)
print("bytes", OUT.stat().st_size)
print("pdf_b64_chars", len(pdf_b64))
print("pages_chars", len(pages_txt))
print("main_stripped_chars", len(main_code))
print("worker_stripped_chars", len(worker_code))
for bid, b in books_obj.items():
    print("book", bid[:8], b["data"]["meta"]["book"], "pages", b["data"]["meta"]["pages"],
          "pdf_b64_chars", len(b["pdfB64"]), "pages_arr", len(b["pages"]))
