export type Settings={enabled:boolean;stop:boolean;overtime:boolean;viewers:boolean;daily:boolean;before:number;late:number;viewerDelay:number;repeat:number};
export const defaults:Settings={enabled:false,stop:true,overtime:true,viewers:true,daily:true,before:5,late:5,viewerDelay:5,repeat:15};
export type Preferences=Pick<Settings,'stop'|'overtime'|'viewers'|'daily'>;
export const defaultPreferences:Preferences={stop:true,overtime:true,viewers:true,daily:true};
export const notificationLabels:Record<keyof Preferences,string>={stop:'Sebelum stop live',overtime:'Live melebihi waktu',viewers:'Viewers belum diisi',daily:'Hasil harian setelah import'};
export function parsePreferences(value:unknown):Preferences|null {
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 for(const k of Object.keys(defaultPreferences))if(typeof v[k]!=='boolean')return null;
 return {stop:v.stop as boolean,overtime:v.overtime as boolean,viewers:v.viewers as boolean,daily:v.daily as boolean};
}
export function parseSettings(value:unknown):Settings|null {
 const prefs=parsePreferences(value);if(!prefs)return null;
 const v=value as Record<string,unknown>;
 if(typeof v.enabled!=='boolean')return null;
 for(const k of ['before','late','viewerDelay','repeat'] as const){
  const n=v[k];if(typeof n!=='number'||!Number.isInteger(n)||n<(k==='repeat'?0:1)||n>60)return null;
 }
 return {...prefs,enabled:v.enabled,before:v.before as number,late:v.late as number,viewerDelay:v.viewerDelay as number,repeat:v.repeat as number};
}
export type ReminderSession={id:string;date:string;slotEnd:number;status:string;endedAt:number|null;coverOf:string|null;viewers:number|null};
export type Reminder={kind:'stop'|'overtime'|'viewers';bucket:number;minutes:number};
export function reminder(s:ReminderSession,now:number,settings:Settings):Reminder|null {
 const end=Date.parse(s.date+'T00:00:00+07:00')+s.slotEnd*60000;
 if(!Number.isFinite(end)||s.slotEnd<1||s.slotEnd>1440)return null;
 if(s.status==='berjalan'&&settings.stop&&now<end&&now>=end-settings.before*60000)return {kind:'stop',bucket:0,minutes:Math.ceil((end-now)/60000)};
 let kind:'overtime'|'viewers',due:number,origin:number;
 if(s.status==='berjalan'&&settings.overtime){kind='overtime';origin=end;due=end+settings.late*60000;}
 else if(s.status==='menunggu_hasil'&&!s.coverOf&&s.viewers===null&&s.endedAt!==null&&settings.viewers){kind='viewers';origin=s.endedAt;due=origin+settings.viewerDelay*60000;}
 else return null;
 if(now<due||now-origin>86400000)return null;
 const bucket=settings.repeat?Math.floor((now-due)/(settings.repeat*60000)):0;
 if(bucket>2||(!settings.repeat&&now-due>60*60000))return null;
 return {kind,bucket,minutes:Math.floor((now-origin)/60000)};
}
export function parseStartCommand(value:unknown):{chatId:string;code:string|null}|null {
 if(!value||typeof value!=='object')return null;
 const m=value as {chat?:{id?:unknown;type?:unknown};from?:{id?:unknown};text?:unknown};
 if(m.chat?.type!=='private'||typeof m.chat.id!=='number'||!Number.isSafeInteger(m.chat.id)||m.chat.id<=0||m.from?.id!==m.chat.id||typeof m.text!=='string')return null;
 const match=/^\/start(?:[ \t]+([^\r\n]*))?$/.exec(m.text.trim());
 if(!match)return null;
 return {chatId:String(m.chat.id),code:match[1]&&/^[A-Za-z0-9_-]{43}$/.test(match[1])?match[1]:null};
}
export function parsePrivateStart(value:unknown):{chatId:string;code:string}|null {
 const start=parseStartCommand(value);
 return start?.code?{chatId:start.chatId,code:start.code}:null;
}
export function startReply(hasCode:boolean,linked:boolean):string {
 if(linked)return '✅ Telegram Hostlive terhubung. Notifikasi pribadi akan dikirim sesuai pengaturan.';
 if(hasCode)return 'Tautan aktivasi tidak valid atau kedaluwarsa. Buka Profil → Telegram saya di Hostlive dan buat tautan baru.';
 return '👋 Selamat datang di Hostlive Bot! Untuk menghubungkan akun, login ke website Hostlive, buka Profil → Telegram saya → Hubungkan Telegram, lalu tekan Start melalui tautan tersebut. Jika sudah terhubung, cek status di Profil.';
}
export type DailyReport={date:string;sessions:number;minutes:number;viewers:number;gmv:string;valid:number;tms:number};
export function reportFingerprint(r:DailyReport){return JSON.stringify([r.date,r.sessions,r.minutes,r.viewers,r.gmv,r.valid,r.tms])}
export function formatReport(r:DailyReport){
 const n=(v:number)=>v.toLocaleString('id-ID');
 const total=r.valid+r.tms;
 return ['📊 Hasil harian LIVE — '+r.date,'Data terbaru setelah import Excel.',...(!r.sessions&&!r.valid&&!r.tms?['Tidak ada aktivitas LIVE tercatat pada tanggal ini.']:[]),'Sesi selesai: '+n(r.sessions),'Durasi live: '+n(r.minutes)+' menit','Viewers tercatat: '+n(r.viewers),'GMV valid: Rp '+BigInt(r.gmv).toLocaleString('id-ID'),'Closing valid: '+n(r.valid),'TMS: '+n(r.tms)+(total?' ('+(r.tms/total*100).toLocaleString('id-ID',{maximumFractionDigits:2})+'%)':''),'Hanya data LIVE milik akun Anda.'].join('\n');
}
