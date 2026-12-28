const fs = require('fs');
const md = fs.readFileSync('/home/user/alsalami/aman-ai/docs/أسئلة-متوقعة.md','utf8');
const lines = md.split('\n');
let html = '', inHr = false;
function esc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function inline(s){ s=esc(s); s=s.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>'); return s; }
let i=0;
while(i<lines.length){
  let ln=lines[i];
  if(/^\|/.test(ln)){ // table
    const rows=[]; while(i<lines.length && /^\|/.test(lines[i])){ rows.push(lines[i]); i++; }
    const body=rows.filter(r=>!/^\|[\s|:-]+\|?$/.test(r));
    html+='<table>';
    body.forEach((r,ri)=>{ const cells=r.split('|').slice(1,-1).map(c=>c.trim());
      html+='<tr>'+cells.map(c=> (ri===0?'<th>':'<td>')+inline(c)+(ri===0?'</th>':'</td>')).join('')+'</tr>'; });
    html+='</table>'; continue;
  }
  if(/^# /.test(ln)) html+='<h1>'+inline(ln.slice(2))+'</h1>';
  else if(/^## /.test(ln)) html+='<h2>'+inline(ln.slice(3))+'</h2>';
  else if(/^### /.test(ln)) html+='<h3>'+inline(ln.slice(4))+'</h3>';
  else if(/^---\s*$/.test(ln)) html+='<hr>';
  else if(/^\*\*س:/.test(ln)) html+='<p class="q">'+inline(ln)+'</p>';
  else if(/^ج:/.test(ln)) html+='<p class="a">'+inline(ln)+'</p>';
  else if(/^- /.test(ln)){ const items=[]; while(i<lines.length && /^- /.test(lines[i])){ items.push(lines[i].slice(2)); i++; } html+='<ul>'+items.map(x=>'<li>'+inline(x)+'</li>').join('')+'</ul>'; continue; }
  else if(ln.trim()==='') {}
  else html+='<p>'+inline(ln)+'</p>';
  i++;
}
const doc=`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
@page{size:A4;margin:18mm 16mm}
*{font-family:'Noto Sans Arabic','Segoe UI',Tahoma,sans-serif}
body{color:#1e293b;line-height:1.75;font-size:12pt}
h1{color:#0f766e;font-size:21pt;border-bottom:3px solid #14b8a6;padding-bottom:8px;margin-bottom:4px}
h2{color:#0f766e;font-size:15pt;margin-top:22px;background:#f0fdfa;padding:7px 11px;border-radius:7px}
h3{color:#334155;font-size:12.5pt;margin-top:14px}
p{margin:6px 0}
.q{font-weight:700;color:#0f172a;margin-top:14px}
.a{color:#334155;background:#f8fafc;padding:7px 11px;border-radius:6px;border-right:3px solid #14b8a6}
hr{border:0;border-top:1px solid #e2e8f0;margin:16px 0}
ul{margin:6px 0;padding-right:20px}
li{margin:4px 0}
table{width:100%;border-collapse:collapse;margin:10px 0;font-size:11pt}
th{background:#0f766e;color:#fff;padding:8px;text-align:right}
td{padding:7px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top}
tr:nth-child(even) td{background:#f8fafc}
strong{color:#0f766e}
</style></head><body>${html}</body></html>`;
fs.writeFileSync('/tmp/claude-0/s/728914357617/scratchpad/qa.html',doc);
(async()=>{ const {chromium}=require('playwright'); const b=await chromium.launch(); const pg=await b.newPage();
  await pg.goto('file:///tmp/claude-0/s/728914357617/scratchpad/qa.html',{waitUntil:'networkidle'});
  await pg.pdf({path:'/home/user/alsalami/aman-ai/docs/أسئلة-متوقعة.pdf',format:'A4',printBackground:true});
  await b.close(); console.log('PDF written'); })();
