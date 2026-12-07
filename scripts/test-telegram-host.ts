import assert from 'node:assert/strict';
import {telegram,TelegramError,botIdentity} from '../lib/telegram-api';
import {encryptToken,decryptToken} from '../lib/telegram-db';
import { defaults, parseSettings, reminder, parsePrivateStart, parseStartCommand, startReply, reportFingerprint, formatReport } from '../lib/telegram-host';
const now=Date.parse('2026-12-07T13:00:00+07:00');
const session={id:'s1',date:'2026-12-07',slotEnd:780,status:'berjalan',endedAt:null,coverOf:null,viewers:null};
assert.equal(reminder(session,now-6*60000,defaults),null);
assert.equal(reminder(session,now-5*60000,defaults)?.kind,'stop');
assert.equal(reminder(session,now,defaults),null);
assert.equal(reminder(session,now+5*60000,defaults)?.kind,'overtime');
assert.equal(reminder(session,now+20*60000,defaults)?.bucket,1);
assert.equal(reminder(session,now+50*60000,defaults),null);
assert.equal(reminder({...session,status:'menunggu_hasil',endedAt:now},now+5*60000,defaults)?.kind,'viewers');
assert.equal(reminder({...session,status:'menunggu_hasil',endedAt:now,viewers:0},now+5*60000,defaults),null);
assert.equal(reminder({...session,status:'selesai'},now+10*60000,defaults),null);
assert.equal(reminder({...session,date:'2026-12-07',slotEnd:1440},Date.parse('2026-12-08T00:05:00+07:00'),defaults)?.kind,'overtime');
assert.equal(reminder({...session,status:'menunggu_hasil',coverOf:'other',endedAt:now},now+5*60000,defaults),null);
assert.equal(parseSettings({...defaults,before:0}),null);
assert.equal(parseSettings({...defaults,repeat:0})?.repeat,0);
assert.equal(parseSettings({...defaults,enabled:'true'}),null);
const code='A'.repeat(43);
assert.deepEqual(parsePrivateStart({chat:{id:123,type:'private'},from:{id:123},text:'/start '+code}),{chatId:'123',code});
assert.equal(parsePrivateStart({chat:{id:-1,type:'group'},from:{id:123},text:'/start '+code}),null);
assert.equal(parsePrivateStart({chat:{id:123,type:'private'},from:{id:456},text:'/start '+code}),null);
const privateMessage=(text:string)=>({chat:{id:123,type:'private'},from:{id:123},text});
assert.deepEqual(parseStartCommand(privateMessage('/start')),{chatId:'123',code:null});
assert.deepEqual(parseStartCommand(privateMessage('/start '+code)),{chatId:'123',code});
assert.deepEqual(parseStartCommand(privateMessage('/start expired')),{chatId:'123',code:null});
assert.equal(parseStartCommand({...privateMessage('/start'),chat:{id:123,type:'group'}}),null);
assert.equal(parseStartCommand(privateMessage('/startother')),null);
assert.equal(parseStartCommand({...privateMessage('/start'),from:{id:456}}),null);
assert.match(startReply(false,false),/Profil/);
assert.match(startReply(true,false),/tidak valid|kedaluwarsa/);
assert.match(startReply(true,true),/terhubung/);
const report={date:'2026-12-07',sessions:2,minutes:120,viewers:200,gmv:'5000000',valid:50,tms:5};
assert.equal(reportFingerprint(report),reportFingerprint({...report}));
assert.notEqual(reportFingerprint(report),reportFingerprint({...report,gmv:'5000001'}));
assert.ok(!formatReport(report).toLowerCase().includes('komisi'));
console.log('PASS: Telegram schedule boundaries, repeats, private pairing, daily report dedup and role-safe fields.');

async function testTransport(){
 const original=globalThis.fetch,key=process.env.TELEGRAM_ENCRYPTION_KEY;
 const fake='123456:fixture-not-a-real-token-123456';
 try{
  process.env.TELEGRAM_ENCRYPTION_KEY='a'.repeat(64);
  const encrypted=encryptToken(fake);
  assert.notEqual(encrypted,fake);
  assert.notEqual(encryptToken(fake),encrypted);
  assert.equal(decryptToken(encrypted),fake);
  process.env.TELEGRAM_ENCRYPTION_KEY='b'.repeat(64);
  assert.throws(()=>decryptToken(encrypted));
  globalThis.fetch=async (url,init)=>{
   assert.equal(String(url),'https://api.telegram.org/bot'+fake+'/getMe');
   assert.equal(init?.redirect,'error');
   return new Response(JSON.stringify({ok:true,result:{id:123456,is_bot:true,username:'fixture_bot'}}));
  };
  assert.deepEqual(await botIdentity(fake),{id:'123456',username:'fixture_bot'});
  globalThis.fetch=async()=>new Response(JSON.stringify({ok:false,error_code:429,parameters:{retry_after:30}}),{status:429});
  await assert.rejects(telegram(fake,'sendMessage',{chat_id:'1001',text:'fixture'}),e=>e instanceof TelegramError&&e.code===429&&e.retryAfter===30&&!e.message.includes(fake));
  globalThis.fetch=async()=>{throw new Error('Synthetic request failure with URL '+fake)};
  await assert.rejects(telegram(fake,'getMe'),e=>e instanceof TelegramError&&e.code===0&&!e.message.includes(fake));
  console.log('PASS: AES-GCM token encryption, mocked Telegram identity, rate-limit handling and redacted network errors.');
 }finally{globalThis.fetch=original;if(key===undefined)delete process.env.TELEGRAM_ENCRYPTION_KEY;else process.env.TELEGRAM_ENCRYPTION_KEY=key}
}
testTransport().catch(()=>{console.error('Telegram transport regression failed');process.exitCode=1});
