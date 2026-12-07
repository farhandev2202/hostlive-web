'use client';
import {useState,useEffect} from 'react';
import {contentLabels,type ContentScope} from '@/lib/content-source';
import {Download,RefreshCw} from 'lucide-react';
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {ShareChart} from './StableCharts';
import {jakartaDate} from '@/lib/time';
import {type AnalysisMode,type AnalysisRow,type analysisSummary} from '@/lib/data-analysis';

type Option={id:string;name:string};
type Data={from:string;to:string;rows:AnalysisRow[];summary:ReturnType<typeof analysisSummary>;studios:Option[];hosts:Option[]};
type Series={name:string;color:string;values:(number|null)[]};
const num=(n:number)=>n.toLocaleString('id-ID',{maximumFractionDigits:1});
const rp=(n:number)=>'Rp '+num(n);
const pct=(n:number)=>num(n)+'%';
const change=(n:number|null,unit='%')=>n===null?'Belum ada pembanding':(n>0?'+':'')+num(n)+unit;
const label=(key:string)=>key.length===10?key.slice(8):key.length===7?new Date(key+'-01T00:00:00Z').toLocaleDateString('id-ID',{month:'short',timeZone:'UTC'}):key;
const status=(r:AnalysisRow)=>r.future?'Belum dimulai':!r.hasData?'Belum ada data':r.partial?'Berjalan':'Tercatat';
const cell=(v:unknown)=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';
function download(d:Data,mode:AnalysisMode,studioId:string,hostId:string,source:ContentScope){
 const rows=[['Mode',mode,'Jenis konten',contentLabels[source],'Studio',d.studios.find(s=>s.id===studioId)?.name||'Semua','Host',d.hosts.find(h=>h.id===hostId)?.name||(hostId==='__unknown__'?'Belum teratribusi':'Semua')],['Periode','Mulai','Selesai','Status','GMV valid','Komisi penjualan','Total order','Order valid','TMS','TMS rate (%)'],...d.rows.map(r=>[r.key,r.from,r.to,status(r),...(r.hasData?[r.gmv,r.commission,r.orders,r.validOrders,r.tms,r.tmsRate]:['','','','','',''])]),['TOTAL',d.from,d.to,'Data tercatat',...(d.summary.hasData?[d.summary.total.gmv,d.summary.total.commission,d.summary.total.orders,d.summary.total.validOrders,d.summary.total.tms,d.summary.tmsRate]:['','','','','',''])]];
 const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='hostlive-analisis-'+mode+'-'+d.from+'-'+d.to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function Trend({title,description,rows,series,format=num}:{title:string;description:string;rows:AnalysisRow[];series:Series[];format?:(n:number)=>string}){
 const [selected,setSelected]=useState<number|null>(null);
 const valid=series.flatMap(s=>s.values.filter((v):v is number=>v!==null&&Number.isFinite(v)));
 const lo=Math.min(0,...valid),hi=Math.max(0,...valid)||(lo===0?1:0),span=hi-lo;
 const x=(i:number)=>rows.length===1?340:64+i*556/Math.max(1,rows.length-1);
 const y=(v:number)=>12+(hi-v)/span*164;
 const ticks=new Set(Array.from({length:5},(_,i)=>Math.round(i*Math.max(0,rows.length-1)/4)));
 const active=selected!==null&&selected<rows.length?selected:Math.max(0,rows.findLastIndex(r=>r.hasData));
 return <Card className="min-w-0"><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent className="space-y-3">
 {!valid.length?<p className="py-10 text-center text-sm text-muted-foreground">Belum ada data untuk grafik ini.</p>:<>
 <div className="stable-legend">{series.map(s=><span key={s.name}><i style={{background:s.color}}/>{s.name}</span>)}</div>
 <svg viewBox="0 0 640 212" className="stable-trend-svg" role="img" aria-label={title}>
 {Array.from({length:5},(_,i)=>{const v=hi-span*i/4,yy=y(v);return <g key={i}><line x1="64" x2="620" y1={yy} y2={yy} stroke="var(--border)" strokeDasharray="3 4"/><text x="55" y={yy+4} textAnchor="end" fontSize="12" fill="var(--muted-foreground)">{new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1}).format(v)}</text></g>})}
 {series.map(s=><g key={s.name}>{s.values.map((v,i)=>v===null?null:<g key={i}>{i>0&&s.values[i-1]!==null&&<line x1={x(i-1)} y1={y(s.values[i-1]!)} x2={x(i)} y2={y(v)} stroke={s.color} strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>}<circle cx={x(i)} cy={y(v)} r={active===i?5:3} fill={s.color}><title>{rows[i].key}: {format(v)}</title></circle></g>)}</g>)}
 {rows.map((r,i)=>ticks.has(i)?<text key={r.key} x={x(i)} y="201" fontSize="12" textAnchor={i===0?'start':i===rows.length-1?'end':'middle'} fill="var(--muted-foreground)">{label(r.key)}</text>:null)}
 </svg>
 <label className="block text-xs text-muted-foreground">Detail periode<select className="mt-1 block w-full rounded-md border border-input bg-background p-2 text-sm text-foreground" value={active} onChange={e=>setSelected(Number(e.target.value))}>{rows.map((r,i)=><option key={r.key} value={i}>{r.key} - {status(r)}</option>)}</select></label>
 <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm" aria-live="polite">{series.map(s=><span key={s.name}>{s.name}: <strong>{s.values[active]==null?'--':format(s.values[active]!)}</strong></span>)}</div>
 </>}
 </CardContent></Card>
}
export function AnalysisData({embedded=false}:{embedded?:boolean}){
 const today=jakartaDate(),nowYear=Number(today.slice(0,4)),years=Array.from({length:nowYear-1999},(_,i)=>nowYear-i);
 const [mode,setMode]=useState<AnalysisMode>('monthly'),[month,setMonth]=useState(today.slice(0,7)),[year,setYear]=useState(nowYear),[startYear,setStartYear]=useState(Math.max(2000,nowYear-4)),[endYear,setEndYear]=useState(nowYear),[studioId,setStudio]=useState(''),[hostId,setHost]=useState(''),[retry,setRetry]=useState(0),[source,setSource]=useState<ContentScope>('all');
 const effectiveSource=studioId||hostId?'live':source;
 const [options,setOptions]=useState<{studios:Option[];hosts:Option[]}>({studios:[],hosts:[]});
 const key=new URLSearchParams({source:effectiveSource,mode,month,year:String(year),startYear:String(startYear),endYear:String(endYear),studioId,hostId}).toString()+':'+retry;
 const [state,setState]=useState<{key:string;data?:Data;error?:string}|null>(null);
 useEffect(()=>{const c=new AbortController();fetch('/api/admin/analytics-data?'+key.split(':')[0],{signal:c.signal,cache:'no-store'}).then(async r=>{const b=await r.json();if(c.signal.aborted)return;if(r.ok&&b.ok){setState({key,data:b});setOptions({studios:b.studios,hosts:b.hosts})}else setState({key,error:b.err||'Gagal memuat data.'})}).catch(()=>{if(!c.signal.aborted)setState({key,error:'Gagal terhubung.'})});return()=>c.abort()},[key]);
 const active=state?.key===key?state:null,d=active?.data;
 const field='mt-1 block h-10 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground';
 const yearSelect=(value:number,onChange:(v:number)=>void,choices=years)=><select className={field} value={value} onChange={e=>onChange(Number(e.target.value))}>{choices.map(y=><option key={y}>{y}</option>)}</select>;
 const modeText=mode==='daily'?'tanggal':mode==='monthly'?'bulan':'tahun';
 const s=d?.summary;
 const series=(metric:'gmv'|'commission'|'tms'|'tmsRate',name:string,color:string):Series=>({name,color,values:d?.rows.map(r=>r.hasData?r[metric]:null)??[]});
 const base=d?.rows.find(r=>r.hasData&&r.gmv>0&&r.commission>0);
 const indexSeries:Series[]=base&&d?[{name:'GMV',color:'var(--chart-1)',values:d.rows.map(r=>r.hasData?100*r.gmv/base.gmv:null)},{name:'Komisi',color:'var(--chart-3)',values:d.rows.map(r=>r.hasData?100*r.commission/base.commission:null)}]:[];
 return <section className="admin-page-stack w-full min-w-0 space-y-6">
 {!embedded&&<header className="space-y-1"><h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Analisis Data</h1><p className="text-sm text-muted-foreground">Pantau tren penjualan, komisi dan kualitas order.</p></header>}
 <Card><CardContent className="space-y-3"><div className="grid grid-cols-3 gap-2" aria-label="Jenis analisis">{([{id:'daily',label:'Harian'},{id:'monthly',label:'Bulanan'},{id:'yearly',label:'Tahunan'}] as const).map(m=><Button key={m.id} variant={mode===m.id?'default':'outline'} onClick={()=>setMode(m.id)} aria-pressed={mode===m.id}>{m.label}</Button>)}</div>
 <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
 {mode==='daily'?<label className="text-xs text-muted-foreground">Bulan<input className={field} type="month" min="2000-01" max={today.slice(0,7)} value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value)}}/></label>:mode==='monthly'?<label className="text-xs text-muted-foreground">Tahun{yearSelect(year,setYear)}</label>:<><label className="text-xs text-muted-foreground">Dari tahun{yearSelect(startYear,y=>{setStartYear(y);setEndYear(v=>Math.min(Math.max(y,v),y+9))},years.filter(y=>y<=endYear&&y>=endYear-9))}</label><label className="text-xs text-muted-foreground">Sampai tahun{yearSelect(endYear,setEndYear,years.filter(y=>y>=startYear&&y<=startYear+9))}</label></>}
 <label className="text-xs text-muted-foreground">Jenis konten<select className={field} disabled={!!(studioId||hostId)} value={effectiveSource} onChange={e=>setSource(e.target.value as ContentScope)}>{Object.entries(contentLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <label className="text-xs text-muted-foreground">Studio<select className={field} value={studioId} onChange={e=>setStudio(e.target.value)}><option value="">Semua studio</option>{options.studios.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
 <label className="text-xs text-muted-foreground">Host aktual<select className={field} value={hostId} onChange={e=>setHost(e.target.value)}><option value="">Semua host</option><option value="__unknown__">Belum teratribusi</option>{options.hosts.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
 </div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>setRetry(x=>x+1)}><RefreshCw className="size-4"/> Muat ulang</Button><Button size="sm" disabled={!d} onClick={()=>d&&download(d,mode,studioId,hostId,effectiveSource)}><Download className="size-4"/> CSV</Button></div></CardContent></Card>
 {!active?<p role="status" className="py-12 text-center text-sm text-muted-foreground">Memuat analisis...</p>:active.error?<p role="alert" className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">{active.error}</p>:d&&s&&<>
 <p className="text-xs text-muted-foreground">{d.from} s.d. {d.to} WIB. Jenis konten: {contentLabels[effectiveSource]}. Berdasarkan baris order/SKU yang telah diimpor, bukan data real-time TikTok.</p>
 <div className="admin-metric-grid grid gap-3">{[{l:'GMV valid',v:s.hasData?rp(s.total.gmv):'--'},{l:'Komisi penjualan',v:s.hasData?rp(s.total.commission):'--'},{l:'Total order',v:s.hasData?num(s.total.orders):'--'},{l:'Total TMS',v:s.hasData?num(s.total.tms):'--'},{l:'TMS rate',v:s.tmsRate===null?'--':pct(s.tmsRate)},{l:'Order valid',v:s.hasData?num(s.total.validOrders):'--'}].map(x=><Card key={x.l}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{x.l}</p><strong className="admin-metric-value block mt-2">{x.v}</strong></CardContent></Card>)}</div>
 <Card><CardHeader><CardTitle>Insight singkat</CardTitle><CardDescription>{s.comparison?'Perubahan dua '+modeText+' kalender terakhir yang selesai: '+s.comparison.previous+' ke '+s.comparison.current:'Perlu dua periode berurutan yang selesai dan memiliki data.'}</CardDescription></CardHeader><CardContent className="space-y-3"><div className="grid gap-3 sm:grid-cols-3">{[{l:'Pertumbuhan GMV',v:change(s.gmvGrowth),n:s.gmvGrowth},{l:'Pertumbuhan komisi',v:change(s.commissionGrowth),n:s.commissionGrowth},{l:'Perubahan TMS rate',v:change(s.tmsChange,' poin %'),n:s.tmsChange===null?null:-s.tmsChange}].map(x=><div key={x.l} className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">{x.l}</p><strong className={'break-words text-sm '+(x.n===null?'':x.n<0?'text-destructive':x.n>0?'text-success':'')}>{x.v}</strong></div>)}</div><p className="text-xs text-muted-foreground">Periode selesai dengan data tercatat:</p><div className="grid gap-2 sm:grid-cols-3 text-sm"><div>GMV tertinggi: <strong>{s.bestGmv?s.bestGmv.key+' / '+rp(s.bestGmv.gmv):'--'}</strong></div><div>Komisi tertinggi: <strong>{s.bestCommission?s.bestCommission.key+' / '+rp(s.bestCommission.commission):'--'}</strong></div><div>TMS rate tertinggi: <strong>{s.highestTms&&s.highestTms.tmsRate!==null?s.highestTms.key+' / '+pct(s.highestTms.tmsRate)+' ('+num(s.highestTms.orders)+' order)':'--'}</strong></div></div></CardContent></Card>
 <div key={key} className="grid min-w-0 gap-4 xl:grid-cols-2"><Trend title="Tren GMV" description={'Per '+modeText+', GMV valid.'} rows={d.rows} series={[series('gmv','GMV','var(--chart-1)')]} format={rp}/><Trend title="Tren komisi" description="Komisi aktual atau estimasi sesuai impor." rows={d.rows} series={[series('commission','Komisi','var(--chart-3)')]} format={rp}/><Trend title="Jumlah TMS" description={'Order tidak memenuhi syarat per '+modeText+'.'} rows={d.rows} series={[series('tms','TMS','var(--destructive)')]}/><Trend title="TMS rate" description="TMS dibagi total order pada masing-masing periode." rows={d.rows} series={[series('tmsRate','TMS rate','var(--destructive)')]} format={pct}/><Trend title="Perbandingan pertumbuhan GMV & komisi" description={base?'Indeks '+base.key+' = 100; membandingkan perubahan relatif, bukan nominal.':'Perlu periode dasar dengan GMV dan komisi positif.'} rows={d.rows} series={indexSeries}/><Card><CardHeader><CardTitle>Kualitas order</CardTitle><CardDescription>Komposisi seluruh order tercatat pada rentang pilihan.</CardDescription></CardHeader><CardContent><ShareChart rows={[{label:'Valid',value:s.total.validOrders},{label:'TMS',value:s.total.tms}]}/></CardContent></Card></div>
 <Card><CardHeader><CardTitle>Rincian per {modeText}</CardTitle><CardDescription>Data kosong dan periode masa depan tidak dianggap nol. Garis terputus jika tidak ada data.</CardDescription></CardHeader><CardContent><div tabIndex={0} className="overflow-x-auto" aria-label="Tabel analisis"><table className="w-full min-w-[760px] text-sm"><thead><tr className="border-b border-border">{['Periode','Status','GMV','Komisi','Order','Valid','TMS','TMS rate'].map((x,i)=><th key={x} className={'p-2 '+(i<2?'text-left':'text-right')}>{x}</th>)}</tr></thead><tbody>{d.rows.map(r=><tr key={r.key} className="border-b border-border"><td className="p-2 whitespace-nowrap">{r.key}</td><td className="p-2 text-xs">{status(r)}</td>{(r.hasData?[rp(r.gmv),rp(r.commission),num(r.orders),num(r.validOrders),num(r.tms),r.tmsRate===null?'--':pct(r.tmsRate)]:Array(6).fill('--')).map((v,i)=><td key={i} className="p-2 text-right whitespace-nowrap tabular-nums">{v}</td>)}</tr>)}</tbody></table></div></CardContent></Card>
 <p className="text-xs text-muted-foreground">GMV bukan pendapatan bisnis. Komisi penjualan dapat berupa estimasi, bukan komisi yang telah dibayar. Filter host dan studio hanya menggunakan LIVE; Video dan Showcase tidak diatribusikan ke host. Insight bersifat hitungan statistik, bukan prediksi.</p>
 </>}
 </section>
}
