'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const html=process.env.ARCHIVE_CHECK_INLINE || fs.readFileSync(process.argv[2] || 'index.html','utf8');
const script=id=>{const m=html.match(new RegExp('<script[^>]*id="'+id+'"[^>]*>([\\s\\S]*?)</script>'));assert.ok(m,id+' missing');return m[1]};
const rows=JSON.parse(script('records')); const ctx=vm.createContext({});
vm.runInContext(script('logic')+'\nglobalThis.model=Ledger;',ctx);
const m=ctx.model; let n=0;
function test(name,fn){fn();n++;console.log('ok '+n+' - '+name)}
test('canonical two receipts',()=>assert.equal(m.check(rows),true));
for(const [field,newValue] of [['id','other'],['by','someone else'],['day','2026-12-30'],['award','won'],['title','invented'],['certificate','https://example.org'],['field','other'],['booth','https://example.org']]){
 test('reject changed '+field,()=>{const d=structuredClone(rows);d[0][field]=newValue;assert.throws(()=>m.check(d))});
}
test('reject duplicate receipt',()=>assert.throws(()=>m.check([rows[0],rows[0]])));
test('reject extra record',()=>assert.throws(()=>m.check(rows.concat(rows[0]))));
test('reject invalid claim',()=>assert.throws(()=>m.inspect(rows,'signed')));
test('reject modified source before inspecting',()=>{const r=structuredClone(rows);r[0].day='2026-12-30';assert.throws(()=>m.inspect(r,'entered'))});
const verbs=['entered','exhibited','won'];
for(const v of verbs){test(v+' / expected evidence and scope',()=>{
 const out=m.inspect(rows,v);
 assert.equal(out.code,({entered:'recorded',exhibited:'public',won:'unknown'})[v]);
 assert.deepEqual(Array.from(out.links,x=>x.url),rows.map(r=>v==='exhibited'?r.booth:r.certificate));
 if(v==='won'){assert.match(out.body,/Neither contains an award field/);assert.match(out.headline,/unknown/);}
 if(v==='exhibited'){assert.match(out.headline,/January 1, 2027/);assert.match(out.body,/date of first display is unknown/);}
})}
test('three documented dates, no input simulates date evidence',()=>{
 assert.deepEqual([...html.matchAll(/<time datetime="([^"]+)"/g)].map(a=>a[1]),['2026-12-30','2026-12-31','2027-01-01']);
 assert.ok(html.includes('No dated receipt in this collection.'));
 assert.ok(html.includes('opening date unknown.'));
 assert.ok(html.includes('The 48 hours are an archive window'));
 assert.ok(!html.includes('data-group="day"'));
});
test('source labels distinguish listings from direct demos',()=>{
 assert.equal([...html.matchAll(/Public exhibition listing <span/g)].length,2);
 assert.ok(html.includes('Download catalog index (.json)'));
 assert.ok(html.includes('not an official certificate'));
});
test('static working links and no automatic remote resources',()=>{
 for(const r of rows)for(const u of [r.certificate,r.booth])assert.ok(html.includes('href="'+u+'"'));
 assert.ok(!/<(?:script|img|iframe|link)\b[^>]*(?:src|href)\s*=\s*["']https?:/i.test(html));
 assert.ok(!/\b(?:fetch\s*\(|XMLHttpRequest\s*\(|localStorage\b|google-analytics)/.test(html));
});
class E{constructor(tag){this.tag=tag;this.dataset={};this.a={};this.l={};this.children=[];this.classList={add:v=>{this.classAdded=v}}}
 setAttribute(k,v){this.a[k]=v} addEventListener(k,fn){this.l[k]=fn}
 replaceChildren(){this.children=[]} append(x){this.children.push(x)} click(){if(this.l.click)this.l.click()} remove(){this.removed=true}}
let controls=[...html.matchAll(/<button[^>]*data-group="([^"]+)" data-value="([^"]+)"/g)].map(([,g,v])=>{let e=new E('button');e.dataset={group:g,value:v};return e});
let els=Object.fromEntries(['records','out','flag','verdict','fact','why','evidence','download'].map(k=>[k,new E(k)]));
els.records.textContent=script('records');const body=new E('body');
ctx.document={body,getElementById:id=>els[id],querySelectorAll:s=>{assert.equal(s,'[data-group]');return controls},createElement:t=>new E(t)};
let saved,href;ctx.Blob=class{constructor(parts){saved=parts.join('')}};ctx.URL={createObjectURL:()=>'blob:local',revokeObjectURL:u=>{href=u}};ctx.setTimeout=fn=>fn();
vm.runInContext(script('interface'),ctx);
test('initial render, no user gesture',()=>{assert.equal(controls.length,3);assert.equal(body.classAdded,'js');assert.equal(els.out.dataset.code,'recorded');assert.equal(els.evidence.children.length,2)});
for(const verb of [...verbs].reverse().concat(verbs)){test('interface simulation / '+verb,()=>{
 controls.find(b=>b.dataset.group==='verb'&&b.dataset.value===verb).click();
 const out=m.inspect(rows,verb);assert.equal(els.out.dataset.code,out.code);assert.equal(els.verdict.textContent,out.title);
 assert.deepEqual(els.evidence.children.map(li=>li.children[0].href),Array.from(out.links,x=>x.url));
 assert.equal(controls.filter(b=>b.a['aria-pressed']==='true').length,1);
})}
test('JSON export stays local and preserves unknowns',()=>{els.download.click();let exported=JSON.parse(saved);assert.deepEqual(exported.records,rows);assert.equal(href,'blob:local');let a=body.children.at(-1);assert.equal(a.download,'jin-studio-catalog-index.json');assert.equal(exported.documentType,'Local catalog index; not organizer-issued certificates');assert.equal(exported.exhibitionObserved,'2027-01-01');assert.deepEqual(exported.window,['2026-12-30','2026-12-31']);assert.equal(a.removed,true)});
console.log(n+' checks passed. Interface checks simulate events; visual browser audit is separate.');
