import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
export async function serveProduction(port=5185){
 const root=path.resolve('studio/dist');
 const server=http.createServer((req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1');
   if(url.pathname==='/robots.txt'){
    res.writeHead(200,{'Content-Type':'text/plain'});res.end(fs.readFileSync(path.join(root,'robots.txt')));return;
   }
   if(url.pathname==='/'){res.writeHead(302,{Location:'/whereprofit/'});res.end();return;}
   if(!url.pathname.startsWith('/whereprofit/')){res.writeHead(404);res.end();return;}
   const name=decodeURIComponent(url.pathname.slice('/whereprofit/'.length))||'index.html';
   const file=path.resolve(root,name);
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
   const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff','.woff2':'font/woff2'}[path.extname(file)]||'application/octet-stream';
   res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(fs.readFileSync(file));
  }catch{res.writeHead(400);res.end();}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)});
 return {url:`http://127.0.0.1:${port}/whereprofit/`,close:()=>new Promise(r=>server.close(r))};
}
