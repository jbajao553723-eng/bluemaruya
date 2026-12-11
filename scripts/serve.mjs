import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
for (const envFile of ['.env.local', '.env']) {
  try {
    for (const line of readFileSync(resolve(envFile), 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!match || process.env[match[1]]) continue;
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch {}
}
const require=createRequire(import.meta.url);
process.env.AUTH_SESSION_SECRET ||= randomBytes(32).toString('hex');
process.env.ACCOUNT_STORE_DIR ||= resolve('.local-members');
const auth=require('../api/auth.js');
const tmdb=require('../api/tmdb.js');
const loginSlides=require('../api/login-slides.js');
const sync=require('../api/sync.js');
const admin=require('../api/admin.js');
const root=resolve('dist');
const types={'.webmanifest':'application/manifest+json; charset=utf-8','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    const name=decodeURIComponent(url.pathname);
    if(name==='/api/auth'||name==='/api/tmdb'||name==='/api/login-slides'||name==='/api/sync'||name==='/api/admin'){
      req.query=Object.fromEntries(url.searchParams);
      if(['POST','PATCH','PUT','DELETE'].includes(req.method)){
        const maxBytes=(name==='/api/sync'||name==='/api/auth'||name==='/api/admin')?524288:2048;
        let body='';for await(const chunk of req){body+=chunk;if(body.length>maxBytes){res.writeHead(413);res.end();return;}}
        req.body=body;
      }
      const handler=name==='/api/auth'?auth:name==='/api/tmdb'?tmdb:name==='/api/login-slides'?loginSlides:name==='/api/sync'?sync:admin;
      return await handler(req,res);
    }
    const file=resolve(root,`.${name==='/'?'/index.html':name}`);
    if(!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
    const data=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});res.end(data);
  }catch{res.writeHead(404);res.end('Not found');}
}).listen(Number(process.env.PORT)||4173,'127.0.0.1',()=>console.log('blue maruya preview: http://127.0.0.1:'+(process.env.PORT||4173)));
