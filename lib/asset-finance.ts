import {isValidDate,jakartaDate} from './time';

export const assetCategories={equipment:'Peralatan elektronik',furniture:'Furniture',vehicle:'Kendaraan',building:'Bangunan',land:'Tanah',other:'Aset tetap lainnya'} as const;
export type AssetCategory=keyof typeof assetCategories;
export type AssetInput={name:string;category:AssetCategory;location:string;acquiredDate:string;quantity:number;cost:number;residual:number;lifeMonths:number;disposedDate:string|null;note:string};
export type AssetRecord=AssetInput&{id:string;updatedAt:number};
export const balanceFields={cash:'Kas tunai',bank:'Saldo rekening bank',tiktok:'Saldo TikTok terkonfirmasi',receivables:'Piutang yang diakui',otherCurrent:'Aset lancar lainnya',otherNonCurrent:'Aset tidak lancar lainnya',shortDebt:'Utang jangka pendek',longDebt:'Utang jangka panjang',capital:'Modal disetor',retained:'Saldo laba / rugi'} as const;
export type BalanceField=keyof typeof balanceFields;
export const balanceKeys=Object.keys(balanceFields) as BalanceField[];
export type BalanceInput=Record<BalanceField,number>&{date:string;note:string};
export type BalanceRecord=BalanceInput&{updatedAt:number};
const int=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const dateOk=(v:unknown,today:string):v is string=>typeof v==='string'&&isValidDate(v)&&v>='2000-01-01'&&v<=today;
export function parseAsset(body:Record<string,unknown>,today=jakartaDate()):AssetInput|null{
 const {category,acquiredDate,quantity,cost,residual,lifeMonths,disposedDate}=body;
 const name=typeof body.name==='string'?body.name.trim():'',location=typeof body.location==='string'?body.location.trim():'',note=typeof body.note==='string'?body.note.trim():null;
 if(!name||name.length>120||location.length>120||note===null||note.length>500||typeof category!=='string'||!Object.hasOwn(assetCategories,category)||!dateOk(acquiredDate,today)||!int(quantity,1,100000)||!int(cost,1,1e12)||!int(residual,0,cost)||!int(lifeMonths,0,600))return null;
 if(category==='land'&&lifeMonths!==0||lifeMonths===0&&residual!==0)return null;
 if(disposedDate!==null&&(!dateOk(disposedDate,today)||disposedDate<acquiredDate))return null;
 return {name,category:category as AssetCategory,location,acquiredDate,quantity,cost,residual,lifeMonths,disposedDate,note};
}
/** Monthly straight-line estimate starts in the month after acquisition, no daily prorating. */
export function monthAge(from:string,to:string){
 const [y,m]=from.split('-').map(Number),[ty,tm]=to.split('-').map(Number);
 return Math.max(0,(ty-y)*12+tm-m);
}
export function assetValue(a:AssetInput,date:string){
 if(a.acquiredDate>date||a.disposedDate!==null&&a.disposedDate<=date)return null;
 const cost=BigInt(a.cost),depreciation=a.lifeMonths===0?0n:(cost-BigInt(a.residual))*BigInt(Math.min(a.lifeMonths,monthAge(a.acquiredDate,date)))/BigInt(a.lifeMonths);
 return {cost:cost.toString(),depreciation:depreciation.toString(),bookValue:(cost-depreciation).toString()};
}
export function assetTotals(assets:AssetInput[],date:string){
 let count=0,quantity=0,cost=0n,depreciation=0n,bookValue=0n;
 for(const a of assets){const v=assetValue(a,date);if(!v)continue;count++;quantity+=a.quantity;cost+=BigInt(v.cost);depreciation+=BigInt(v.depreciation);bookValue+=BigInt(v.bookValue)}
 return {count,quantity,cost:cost.toString(),depreciation:depreciation.toString(),bookValue:bookValue.toString()};
}
export function parseBalance(body:Record<string,unknown>,today=jakartaDate()):BalanceInput|null{
 if(!dateOk(body.date,today)||typeof body.note!=='string'||body.note.trim().length>500)return null;
 const values={} as Record<BalanceField,number>;
 for(const key of balanceKeys){const v=body[key];if(!int(v,key==='retained'?-1e12:0,1e12))return null;values[key]=v}
 return {...values,date:body.date,note:body.note.trim()};
}
export function calculateBalance(b:BalanceInput,bookValue:string){
 const sum=(keys:BalanceField[])=>keys.reduce((n,k)=>n+BigInt(b[k]),0n);
 const current=sum(['cash','bank','tiktok','receivables','otherCurrent']);
 const nonCurrent=BigInt(bookValue)+BigInt(b.otherNonCurrent);
 const assets=current+nonCurrent,liabilities=sum(['shortDebt','longDebt']),equity=sum(['capital','retained']);
 const right=liabilities+equity,difference=assets-right;
 return {current:current.toString(),nonCurrent:nonCurrent.toString(),assets:assets.toString(),liabilities:liabilities.toString(),equity:equity.toString(),right:right.toString(),difference:difference.toString(),balanced:difference===0n};
}
