import {requireUser,ok,fail,readJson} from '@/lib/http';
import {config,createPairing,disconnect,preferences} from '@/lib/telegram-db';
import {query,execute,type RowDataPacket} from '@/lib/db';
import {parsePreferences} from '@/lib/telegram-host';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){
 const auth=await requireUser();if(auth.error)return auth.error;if(auth.user.role!=='host')return fail('Akses ditolak.',403);
 try{
  const c=await config();
  const [link]=await query<RowDataPacket>('SELECT chat_id,preferences_json,linked_at FROM telegram_links WHERE host_id=? AND bot_id=?',[auth.user.id,c.botId]);
  return ok({configured:!!c.tokenEnc&&!!c.username,enabled:c.settings.enabled,username:c.username,chatId:link?String(link.chat_id):null,preferences:preferences(link?.preferences_json)});
 }catch{return fail('Koneksi Telegram belum tersedia.',503)}
}
export async function POST(req:Request){
 const auth=await requireUser();if(auth.error)return auth.error;if(auth.user.role!=='host')return fail('Akses ditolak.',403);
 const body=await readJson(req);
 try{
  if(body.action==='disconnect'){await disconnect(auth.user.id);return ok()}
  const c=await config();
  if(!c.tokenEnc||!c.username||!c.botId)return fail('Bot belum dikonfigurasi Admin.',409);
  if(body.action==='pair'){
   const code=await createPairing(auth.user.id,c.botId);
   return ok({url:'https://t.me/'+c.username+'?start='+code});
  }
  if(body.action==='preferences'){
   const prefs=parsePreferences(body.preferences);if(!prefs)return fail('Preferensi tidak valid.');
   const result=await execute('UPDATE telegram_links SET preferences_json=? WHERE host_id=? AND bot_id=?',[JSON.stringify(prefs),auth.user.id,c.botId]);
   if(!result.affectedRows)return fail('Hubungkan Telegram terlebih dahulu.',409);
   return ok();
  }
  return fail('Aksi tidak valid.');
 }catch{return fail('Gagal memperbarui Telegram.',500)}
}
