'use client';
import {useState} from 'react';
type Point={label:string;value:number;detail?:string};
type Series={label:string;value:number;color?:string};
const palette=['var(--chart-1)','var(--chart-3)','var(--chart-4)','var(--chart-2)','var(--chart-7)','var(--chart-6)'];
const compact=(v:number)=>new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1}).format(v);
const number=(v:number)=>Number(v).toLocaleString('id-ID',{maximumFractionDigits:1});
const safe=(v:number)=>Number.isFinite(Number(v))?Number(v):0;
function Empty(){return <div className="stable-chart-empty" role="status">Belum ada data pada periode ini.</div>}
export function TrendChart({points,format=number,label='GMV'}:{points:Point[];format?:(n:number)=>string;label?:string}){
 const [selected,setSelected]=useState<number|null>(null);
 if(!points.length)return <Empty/>;
 const values=points.map(p=>safe(p.value)),bottom=Math.min(0,...values),top=Math.max(0,...values)||(bottom===0?1:0),span=top-bottom;
 const plot={left:64,right:620,top:16,bottom:184},w=plot.right-plot.left,h=plot.bottom-plot.top;
 const xs=(i:number)=>points.length===1?plot.left+w/2:plot.left+i*w/(points.length-1);
 const ys=(v:number)=>plot.top+(top-v)/span*h,zero=ys(0);
 const coords=values.map((v,i)=>[xs(i),ys(v)]);
 const line=coords.map(([x,y],i)=>(i?'L':'M')+x+' '+y).join(' ');
 const fill=line+' L '+coords.at(-1)![0]+' '+zero+' L '+coords[0][0]+' '+zero+' Z';
 const active=selected!==null&&selected<points.length?selected:values.indexOf(Math.max(...values));
 const ix=active>=0?active:0,p=points[ix];
 const labels=new Set([0,points.length-1,...Array.from({length:5},(_,i)=>Math.round(i*(points.length-1)/4))]);
 return <div className="stable-chart" data-chart="trend">
 <div className="stable-chart-focus" aria-live="polite"><span>{p.detail??p.label}</span><strong>{format(values[ix])}</strong></div>
 <svg viewBox="0 0 640 216" width="100%" role="img" aria-label={label+' menurut periode'} className="stable-trend-svg">
 {Array.from({length:5},(_,i)=>{const v=top-span*i/4,y=plot.top+h*i/4;return <g key={i}><line x1={plot.left} x2={plot.right} y1={y} y2={y} stroke="var(--border)" strokeDasharray="3 4"/><text x={plot.left-9} y={y+4} textAnchor="end" fill="var(--muted-foreground)" fontSize="13">{compact(v)}</text></g>})}
 <path d={fill} fill="var(--chart-1)" fillOpacity=".14"/>
 <path d={line} stroke="var(--chart-1)" strokeWidth="2.5" fill="none" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
 {coords.map(([x,y],i)=><g key={i}><circle cx={x} cy={y} r={i===ix?5:3} fill="var(--chart-1)"><title>{points[i].detail??points[i].label}: {format(values[i])}</title></circle>{labels.has(i)&&<text x={x} y="207" textAnchor={i===0?'start':i===points.length-1?'end':'middle'} fill="var(--muted-foreground)" fontSize="13">{points[i].label}</text>}</g>)}
 </svg>
 <div className="stable-chart-picker"><select aria-label={'Pilih tanggal '+label} value={ix} onChange={e=>setSelected(Number(e.target.value))}>{points.map((p,i)=><option key={i} value={i}>{p.detail??p.label} - {format(values[i])}</option>)}</select></div>
 </div>
}
export function RankedBars({rows,format=number,label='Nilai'}:{rows:Point[];format?:(n:number)=>string;label?:string}){
 if(!rows.length)return <Empty/>;
 const max=Math.max(1,...rows.map(r=>Math.abs(safe(r.value))));
 return <div className="stable-rank" data-chart="bars" aria-label={label}>{rows.map((r,i)=><div className="stable-rank-row" key={i}><div className="stable-rank-label"><span>{r.label}</span><strong>{format(safe(r.value))}</strong></div><div className="stable-rank-track" title={r.label+': '+format(safe(r.value))}><span style={{width:Math.abs(safe(r.value))/max*100+'%',background:safe(r.value)<0?'var(--destructive)':'var(--chart-1)'}}/></div></div>)}</div>
}
export function ShareChart({rows,format=number}:{rows:Point[];format?:(n:number)=>string}){
 const positive=rows.filter(r=>safe(r.value)>0),total=positive.reduce((n,r)=>n+safe(r.value),0);
 if(!total)return <Empty/>;
 let offset=0;const segments=positive.map((r,i)=>{const start=offset;offset+=safe(r.value)/total*100;return {start,end:offset,color:palette[i%palette.length]}});
 return <div className="stable-share" data-chart="share"><div className="stable-donut" role="img" aria-label={'Total '+format(total)} style={{background:'conic-gradient('+segments.map(s=>s.color+' '+s.start+'% '+s.end+'%').join(',')+')'}}><div><small>Total</small><strong>{format(total)}</strong></div></div><div className="stable-share-list">{positive.map((r,i)=><div key={i}><span className="stable-share-dot" style={{background:segments[i].color}}/><span className="stable-share-name">{r.label}</span><strong>{(safe(r.value)/total*100).toFixed(1)}%</strong><small>{format(safe(r.value))}</small></div>)}</div></div>
}
export function StackedBars({rows}:{rows:{label:string;series:Series[]}[]}){
 if(!rows.length)return <Empty/>;
 const max=Math.max(1,...rows.map(r=>r.series.reduce((n,s)=>n+Math.max(0,safe(s.value)),0)));
 const legend=rows[0].series;
 return <div className="stable-rank" data-chart="stacked"><div className="stable-legend">{legend.map((s,i)=><span key={i}><i style={{background:s.color??palette[i%palette.length]}}/>{s.label}</span>)}</div>{rows.map((r,i)=><div key={i} className="stable-rank-row"><div className="stable-rank-label"><span>{r.label}</span><strong>{r.series.map(s=>number(s.value)).join(' / ')}</strong></div><div className="stable-rank-track">{r.series.map((s,j)=><span key={j} title={s.label+': '+number(s.value)} style={{width:Math.max(0,safe(s.value))/max*100+'%',background:s.color??palette[j%palette.length]}}/>)}</div></div>)}</div>
}
