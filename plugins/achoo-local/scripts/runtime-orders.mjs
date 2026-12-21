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

// 只保存请求摘要、取景参数和跟单编号，不保存文稿、素材或凭据。字段顺序不改变请求身份。
function fingerprint(value){
  return createHash('sha256').update(JSON.stringify(value,(_,v)=>
    v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v
  )).digest('hex')
}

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
      db.exec('CREATE TABLE IF NOT EXISTS attempts(connectionId TEXT NOT NULL,requestId TEXT NOT NULL,'+
        'digest TEXT NOT NULL,PRIMARY KEY(connectionId,requestId)) STRICT')
      db.exec('CREATE TABLE IF NOT EXISTS frames(connectionId TEXT NOT NULL,requestId TEXT NOT NULL,'+
        'digest TEXT NOT NULL,plan TEXT NOT NULL,PRIMARY KEY(connectionId,requestId)) STRICT')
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
        recordFrame(id,key,input,crop){
          run('INSERT INTO frames VALUES(?,?,?,?) ON CONFLICT(connectionId,requestId) DO UPDATE SET '+
            'plan=excluded.plan,digest=excluded.digest',id,key,fingerprint(input),JSON.stringify(crop))
        },
        frame(id,key,input){
          const row=db.prepare('SELECT digest,plan FROM frames WHERE connectionId=? AND requestId=?').get(id,key)
          if(!row)return
          if(row.digest!==fingerprint(input))throw Error('IDEMPOTENCY_CONFLICT')
          const {role,sha256,width,height,orientation,rotation,mirrored,aspect,rect}=JSON.parse(row.plan)
          check(role===input.role&&typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256)&&
            ['9:16','16:9','4:3','1:1','3:4'].includes(aspect)&&typeof mirrored==='boolean'&&
            [orientation,rotation,width,height,rect?.x,rect?.y,rect?.width,rect?.height].every(Number.isSafeInteger))
          return {role,sha256,width,height,orientation,rotation,mirrored,aspect,
            rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height}}
        },
        known(id,key,payload){
          const row=db.prepare('SELECT digest FROM attempts WHERE connectionId=? AND requestId=?').get(id,key)
          if(row&&row.digest!==fingerprint(payload))throw Error('IDEMPOTENCY_CONFLICT')
          return !!row
        },
        claim(id,key,payload,requests=[]){
          db.exec('BEGIN IMMEDIATE')
          try{
            const hash=fingerprint(payload)
            const keys=new Set([key,...requests])
            for(const k of keys){
              if(run('INSERT OR IGNORE INTO attempts VALUES(?,?,?)',id,k,hash)===0){
                if(k!==key)throw Error('IDEMPOTENCY_CONFLICT')
                this.known(id,k,payload)
                db.exec('ROLLBACK')
                return false
              }
            }
            const ok=requests.every(k=>run('INSERT OR IGNORE INTO pending VALUES(?,?,NULL)',id,k)===1)
            db.exec(ok?'COMMIT':'ROLLBACK')
            return ok
          }catch(e){db.exec('ROLLBACK');throw e}
        },
        rejected(id,keys){
          db.exec('BEGIN IMMEDIATE')
          try{
            for(const key of keys){
              run('DELETE FROM attempts WHERE connectionId=? AND requestId=?',id,key)
              run('DELETE FROM pending WHERE connectionId=? AND requestId=? AND orderId IS NULL',id,key)
            }
            db.exec('COMMIT')
          }catch(e){db.exec('ROLLBACK');throw e}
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
