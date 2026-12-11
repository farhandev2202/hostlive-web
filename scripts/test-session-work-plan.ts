import {fmtActualSessionTime} from '../lib/time';
import assert from 'node:assert/strict';
import {sessionBoardSlots,sessionWorkChoices,studioScheduleKey,studioScheduleName,validChoiceSlot} from '../lib/session-work-plan';
const date='2026-12-07',studio={id:'s',openHour:6,closeHour:22,dates24h:[],allowedHostIds:null};
const row={id:'x',date,slotStart:370,slotEnd:420,status:'selesai',endedAt:Date.parse(date+'T07:00:00+07:00'),flexible:false};
const blocks=sessionBoardSlots(studio,date,[row]);
assert.equal(blocks.length,16);assert.deepEqual(blocks[0],{start:370,end:420,session:row,flexible:false});
assert.deepEqual(blocks[1],{start:420,end:480,flexible:false});
const flex={...studio,config:{mode:'custom' as const,duration:null,assignments:[],backup:'all' as const,backupIds:[]}};
const short={...row,slotStart:360,slotEnd:1320,flexible:true};
assert.deepEqual(sessionBoardSlots(flex,date,[short]).map(x=>[x.start,x.end]),[[360,420],[420,1320]]);
const choices=sessionWorkChoices(studio,date);
assert.equal(choices[0].duration,60);assert.equal(validChoiceSlot(choices[0],480,540),true);assert.equal(validChoiceSlot(choices[0],480,600),false);
assert.equal(validChoiceSlot(choices[0],300,360),false);
assert.equal(sessionWorkChoices({...studio,dates24h:[date]},date)[0].close,1440);
const normal={id:'normal',name:'Normal',open:360,close:1320,duration:60,hostCount:2,hostSelectable:true};
const single={...normal,id:'single',name:'Sendiri',open:480,close:1020,duration:null,hostCount:1};
const withRules={...studio,workRules:{defaultId:'normal',options:[normal,single]}};
assert.equal(sessionWorkChoices(withRules,date).length,2);
assert.equal(validChoiceSlot(sessionWorkChoices(withRules,date)[1],480,900),true);
assert.equal(sessionBoardSlots({...studio,active:false},date,[row]).length,1);
assert.equal(sessionBoardSlots({...studio,dates24h:[date]},date,[]).length,24);
assert.equal(sessionBoardSlots({...studio,config:{mode:'regular',duration:90,assignments:[],backup:'all',backupIds:[]}},date,[])[0].end,450);
console.log('PASS: board uses actual session and configured slot sizes, flexible remainder, historical work choices and campaign bounds.');

const promoDate='2026-12-12';
const promo={...studio,campaigns:[{name:'Promo 12.12',start:Date.parse(promoDate+'T00:00:00+07:00'),end:Date.parse('2026-12-13T00:00:00+07:00')}]};
const promoSlots=sessionBoardSlots(promo,promoDate,[]);
assert.equal(promoSlots.length,24);
assert.deepEqual(promoSlots.at(-1),{start:1380,end:1440,flexible:false});
assert.equal(studioScheduleName(promo,promoDate,1380),'Promo 12.12');
assert.equal(studioScheduleName(promo,'2026-12-13',360),'Reguler');
assert.equal(sessionBoardSlots(promo,'2026-12-13',[]).length,16);
assert.notEqual(studioScheduleKey(promo,promoDate),studioScheduleKey(studio,promoDate));
assert.notEqual(studioScheduleKey(studio,promoDate),studioScheduleKey(studio,'2026-12-13'));

const changed={...withRules,dailyOperation:{date,enabled:true,revisions:[
 {mode:'rotation' as const,open:360,close:1320,duration:60,hosts:[],effective:0,option:normal},
 {mode:'single' as const,open:480,close:1020,duration:null,hosts:['host'],effective:720,option:single},
]}};
assert.equal(studioScheduleName(changed,date,660),'Normal');
assert.equal(studioScheduleName(changed,date,720),'Sendiri');

const afterMidnight=Date.parse('2026-12-13T00:03:00+07:00');
const beforeMidnight=Date.parse('2026-12-12T23:46:00+07:00');
assert.equal(fmtActualSessionTime({startedAt:beforeMidnight,endedAt:afterMidnight}),'12/12/2026 23:46:00 WIB ? 13/12/2026 00:03:00 WIB');
assert.equal(fmtActualSessionTime({startedAt:beforeMidnight,endedAt:null}),'12/12/2026 23:46:00 WIB ? belum selesai');
