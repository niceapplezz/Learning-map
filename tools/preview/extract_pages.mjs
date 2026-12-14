import {getDocument} from "../../frontend/node_modules/pdfjs-dist/legacy/build/pdf.min.mjs";
import {fileURLToPath} from "node:url";
import {writeFileSync} from "node:fs";
const resources=fileURLToPath(new URL("../../frontend/node_modules/pdfjs-dist/",import.meta.url));
const p=process.argv[2], out=process.argv[3];
const doc=await getDocument({url:p,isEvalSupported:false,cMapPacked:true,cMapUrl:resources+'cmaps/',standardFontDataUrl:resources+'standard_fonts/'}).promise;
const parts=[];
for(let n=1;n<=doc.numPages;n++){
  const page=await doc.getPage(n);
  const t=await page.getTextContent();
  const text=t.items.map(i=>i.str).join('');
  parts.push('PDF '+n+' / '+doc.numPages+'\n'+text);
  if(n%100===0)console.error('page',n,'/',doc.numPages);
}
writeFileSync(out, parts.join('\n'), 'utf8');
console.log('DONE pages='+doc.numPages+' bytes='+(new TextEncoder().encode(parts.join('\n'))).length+' -> '+out);
