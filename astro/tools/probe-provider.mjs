// Interactive operator-only diagnosis. Input is masked and kept in memory;
// nothing is written to disk, configuration, or public statistics.
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {collectors,safeFailure} from './media-kit-collectors.mjs';
async function secret(label){
 if(!process.stdin.isTTY)throw Error('Interactive terminal required');
 let muted=false;
 const output=new Writable({write(chunk,encoding,callback){if(!muted)process.stdout.write(chunk,encoding);callback();}});
 const rl=createInterface({input:process.stdin,output,terminal:true});
 try{const pending=rl.question(label+': ');muted=true;return (await pending).trim();}
 finally{rl.close();process.stdout.write('\n');}
}
try{
 const provider=process.argv[2];if(!['youtube','twitch','kick'].includes(provider))throw Error('Unsupported probe');
 const env=provider==='youtube'?{YOUTUBE_API_KEY:await secret('YouTube API key')}:provider==='kick'?{KICK_CLIENT_ID:await secret('Kick client ID'),KICK_CLIENT_SECRET:await secret('Kick client secret')}:{TWITCH_CLIENT_ID:await secret('Twitch client ID'),TWITCH_CLIENT_SECRET:await secret('Twitch client secret')};
 try{const result=await collectors(env,{})[provider]();console.log(JSON.stringify({provider,status:'ok',metrics:result}));}
 catch(error){console.log(JSON.stringify({provider,status:'failed',reason:safeFailure(error)}));process.exitCode=1;}
 finally{for(const key of Object.keys(env))env[key]='';}
}catch{console.error('Interactive provider probe could not complete. No credentials saved.');process.exitCode=1;}
