import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {accepts} from './runtime-tools.mjs'

const check=ok=>{if(!ok)throw Error('TRACKING')}
function guarded(p){
  check(path.isAbsolute(p)&&path.normalize(p)===p&&path.dirname(p)!==p&&
    (process.platform!=='win32'||/^[a-z]:\\/i.test(p)))
  check(fs.realpathSync.native(p)===p)
  for(;p!==path.dirname(p);p=path.dirname(p))check(fs.lstatSync(p).isDirectory())
}

// 凭据由连接层维护。这里只保留绑定到原授权的请求号与工单号。
export async function openJournal({home=os.homedir(),origin,profile},create){
  const dir=path.join(home,'.achoo-local-orders')
  const key=createHash('sha256').update(JSON.stringify([origin,profile])).digest('hex')
  const file=path.join(dir,key+'.sqlite')
  if(!create&&!fs.existsSync(file))return
  try{
    guarded(home)
    try{fs.mkdirSync(dir,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
    guarded(dir)
    if(process.platform!=='win32'){
      const stat=fs.lstatSync(dir)
      check(stat.uid===process.getuid()&&(stat.mode&0o077)===0)
    }
    try{fs.closeSync(fs.openSync(file,'wx',0o600))}catch(e){if(e.code!=='EEXIST')throw e}
    for(const suffix of ['','-journal','-wal','-shm']){
      const p=file+suffix,s=fs.lstatSync(p,{throwIfNoEntry:false})
      if(s)check(s.isFile()&&s.nlink===1&&fs.realpathSync.native(p)===p)
    }
    const {DatabaseSync}=await import('node:sqlite')
    const db=new DatabaseSync(file,{timeout:2000})
    try{
      db.exec('PRAGMA trusted_schema=OFF; CREATE TABLE IF NOT EXISTS pending('+
        'connectionId TEXT NOT NULL,requestId TEXT NOT NULL,orderId TEXT,PRIMARY KEY(connectionId,requestId)) STRICT')
      const run=(sql,...args)=>db.prepare(sql).run(...args).changes
      return {
        close(){db.close()},
        has(){return !!db.prepare('SELECT 1 FROM pending LIMIT 1').get()},
        pending(id){
          const rows=db.prepare('SELECT requestId,orderId FROM pending WHERE connectionId=?').all(id)
          for(const {orderId,requestId} of rows){
            check(accepts('achoo_status',{requestId})&&(!orderId||accepts('achoo_status',{orderId})))
          }
          return rows.map(({requestId,orderId})=>({requestId,...(orderId&&{orderId})}))
        },
        claim(id,requestId){
          return run('INSERT OR IGNORE INTO pending VALUES(?,?,NULL)',id,requestId)===1
        },
        bind(id,requestId,orderId){
          run('UPDATE pending SET orderId=? WHERE connectionId=? AND requestId=? AND orderId IS NULL',orderId,id,requestId)
        },
        forget(id,orderId,requestId){
          run('DELETE FROM pending WHERE connectionId=? AND (orderId=? OR requestId=?)',id,orderId??null,requestId??null)
        }
      }
    }catch(e){db.close();throw e}
  }catch{throw Error('TRACKING')}
}
