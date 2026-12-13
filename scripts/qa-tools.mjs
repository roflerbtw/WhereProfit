import fs from 'node:fs';
import path from 'node:path';
export function toolEntry(name,entry,variable){
 const configured=process.env[variable];
 const resolved=configured?(configured.endsWith('.js')||configured.endsWith('.mjs')?configured:path.join(configured,entry)):path.resolve('.qa-tools','node_modules',name,entry);
 if(!fs.existsSync(resolved))throw Error('Optional QA tool missing: '+name+'. Follow README instructions for .qa-tools or set '+variable);
 return resolved;
}
