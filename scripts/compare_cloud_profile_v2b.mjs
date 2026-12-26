// Offline V2a -> V2b comparison. Reads already collected JSONs, never fetches.
import {readFileSync,writeFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {compareV2bFrames} from './cloud_profile_v2b_core.mjs';
const {values}=parseArgs({options:{profile:{type:'string'},coverage:{type:'string'},rain:{type:'string'},convection:{type:'string'},out:{type:'string'}}});
if(!values.profile||!values.coverage)throw Error('Usage: node scripts/compare_cloud_profile_v2b.mjs --profile INPUT --coverage INPUT [--rain INPUT] [--convection INPUT] [--out NEW_FILE]');
const read=path=>path?JSON.parse(readFileSync(path,'utf8')):null;
const p=read(values.profile),c=read(values.coverage);
const result=compareV2bFrames(p,c,read(values.rain),read(values.convection));
if(values.out){
 const candidate={...p,experimental_cloud_profile:'v2b',frame:{...p.frame,profile:Buffer.from(result.output).toString('base64')}};
 writeFileSync(values.out,JSON.stringify(candidate),{flag:'wx'});
}
console.log(JSON.stringify(result.metrics,null,2));
