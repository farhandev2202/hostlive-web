export class TelegramError extends Error {
 constructor(readonly code:number,readonly retryAfter=0){super('Telegram API gagal ('+code+').')}
}
export function validToken(token:unknown):token is string{return typeof token==='string'&&/^\d{5,20}:[A-Za-z0-9_-]{20,100}$/.test(token)}
export async function telegram<T>(token:string,method:'getMe'|'getUpdates'|'sendMessage',payload:Record<string,unknown>={}):Promise<T>{
 if(!validToken(token))throw new TelegramError(401);
 let response:Response;
 try{response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000),cache:'no-store',redirect:'error'})}catch{throw new TelegramError(0)}
 let body:{ok?:boolean;result?:T;error_code?:number;parameters?:{retry_after?:number}};
 try{body=await response.json()}catch{throw new TelegramError(response.status)}
 if(!response.ok||body.ok!==true||body.result===undefined)throw new TelegramError(body.error_code??response.status,Math.min(86400,Math.max(0,Number(body.parameters?.retry_after)||0)));
 return body.result;
}
export async function botIdentity(token:string){
 const bot=await telegram<{id:number;is_bot:boolean;username:string}>(token,'getMe');
 if(!bot.is_bot||!Number.isSafeInteger(bot.id)||bot.id<=0||!/^[A-Za-z0-9_]{5,64}$/.test(bot.username))throw new TelegramError(400);
 return {id:String(bot.id),username:bot.username};
}
