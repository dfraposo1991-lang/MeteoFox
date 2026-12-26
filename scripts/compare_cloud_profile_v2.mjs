// Offline experiment: no network or data collection, no production writes.
import {readFileSync,writeFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {compareFrames} from './cloud_profile_v2_core.mjs';
const {values}=parseArgs({options:{profile:{type:'string'},coverage:{type:'string'},convection:{type:'string'},out:{type:'string'}}});
if(!values.profile||!values.coverage)throw Error('Usage: node scripts/compare_cloud_profile_v2.mjs --profile INPUT --coverage INPUT [--convection INPUT] [--out NEW_FILE]');
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const p=read(values.profile),c=read(values.coverage),pair=values.convection?read(values.convection):null;
const result=compareFrames(p,c,pair);
if(values.out){
  // Never overwrite existing files (including operational profile or coverage).
  const candidate={...p,experimental_cloud_profile:'v2a',frame:{...p.frame,profile:Buffer.from(result.output).toString('base64')}};
  writeFileSync(values.out,JSON.stringify(candidate),{flag:'wx'});
}
console.log(JSON.stringify(result.metrics,null,2));
