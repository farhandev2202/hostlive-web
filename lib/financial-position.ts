import {isValidDate,jakartaDate} from './time';
export type PositionInput={date:string;cashBank:number;debt:number;otherAssets:number;note:string};
export type PositionAnchor=PositionInput&{updatedAt:number;legacy:boolean};
export type Position={cashBank:string|null;tiktok:string|null;fixedAssets:string;otherAssets:string|null;debt:string|null;totalAssets:string|null;netWorth:string|null;issues:string[]};
export function parsePosition(body:Record<string,unknown>,today=jakartaDate()):PositionInput|null{
 const {date,cashBank,debt,otherAssets}=body,note=typeof body.note==='string'?body.note.trim():null;
 const valid=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=1e13;
 if(typeof date!=='string'||!isValidDate(date)||date<'2000-01-01'||date>today||!valid(cashBank)||!valid(debt)||!valid(otherAssets)||note===null||note.length>500)return null;
 return {date,cashBank,debt,otherAssets,note};
}
export function calculatePosition(anchor:PositionAnchor|null,cash:string|null,tiktok:string|null,fixedAssets:string,debtChange:string):Position{
 const debt=(BigInt(anchor?.debt??0)+BigInt(debtChange)).toString(),otherAssets=String(anchor?.otherAssets??0);
 const issues:string[]=[];
 if(cash===null)issues.push('Perkiraan kas tidak tersedia.');
 if(tiktok===null)issues.push('Atur saldo awal TikTok di Komisi & saldo.');
 if(cash!==null&&BigInt(cash)<0n)issues.push('Perkiraan uang negatif. Periksa transaksi dan koreksi saldo.');
 if(tiktok!==null&&BigInt(tiktok)<0n)issues.push('Estimasi saldo TikTok negatif. Periksa saldo awal dan import.');
 if(debt!==null&&BigInt(debt)<0n)issues.push('Perkiraan utang negatif. Periksa pembayaran pokok atau saldo awal.');
 const complete=cash!==null&&tiktok!==null&&debt!==null&&otherAssets!==null&&issues.length===0;
 const total=complete?BigInt(cash)+BigInt(tiktok)+BigInt(fixedAssets)+BigInt(otherAssets):null;
 return {cashBank:cash,tiktok,fixedAssets,otherAssets,debt,totalAssets:total?.toString()??null,netWorth:total!==null&&debt!==null?(total-BigInt(debt)).toString():null,issues};
}
/** Pending commission is potential only; never add it to realized net worth. */
export function potentialAssets(totalAssets:string|null,pending:string):string|null{
 if(totalAssets===null||BigInt(pending)<0n)return null;
 return (BigInt(totalAssets)+BigInt(pending)).toString();
}
