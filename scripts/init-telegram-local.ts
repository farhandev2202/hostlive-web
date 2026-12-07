import {getPool,query,type RowDataPacket} from '../lib/db';
import {ensureTelegramTables,telegramSchema} from '../lib/telegram-db';
async function main(){
 if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive only.');
 const [db]=await query<RowDataPacket>('SELECT DATABASE() AS db');if(db.db!=='hostlive')throw Error('Unexpected database.');
 await ensureTelegramTables();console.log('PASS: '+telegramSchema.length+' Telegram tables initialized (no bot enabled).');
}
main().catch(()=>{console.error('Telegram initialization failed');process.exitCode=1}).finally(()=>getPool().end());
