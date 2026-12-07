import {tick} from '../lib/telegram-worker';
import {getPool} from '../lib/db';
let stopping=false;
process.on('SIGINT',()=>{stopping=true});process.on('SIGTERM',()=>{stopping=true});
async function main(){
 console.log('Host Telegram worker started. No token is printed.');
 while(!stopping){try{await tick()}catch{console.error('Telegram tick failed')}if(!stopping)await new Promise(r=>setTimeout(r,10000))}
}
main().catch(()=>{process.exitCode=1}).finally(()=>getPool().end());
