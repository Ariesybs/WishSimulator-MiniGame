'use strict'
const {DatabaseSync} = require('node:sqlite')
const {createHash} = require('node:crypto')
const {Problem,match,text,safeText,compact,subject,icons,template} = require('./library')
const {prompt,replyStyle} = require('./providers')

function inboxStore(db,now) {
  db.exec(`CREATE TABLE IF NOT EXISTS inbox (
    id INTEGER PRIMARY KEY, received TEXT NOT NULL, player TEXT NOT NULL, wish TEXT NOT NULL,
    source TEXT NOT NULL, gift TEXT NOT NULL, reply TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS inbox_time ON inbox(received DESC,id DESC);
    CREATE INDEX IF NOT EXISTS inbox_player ON inbox(player,received DESC);`)
  const insert=db.prepare('INSERT INTO inbox(received,player,wish,source,gift,reply) VALUES(?,?,?,?,?,?)')
  function redact(s) {
    // 在等长副本上识别全角联系方式，未命中部分沿用原文。
    const mirror=s.replace(/[！-～　]/g,c=>c.normalize('NFKC'))
    const contacts=/[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\d[ -]?){6,}\d[Xx]?|(?:微信号?|QQ|电话)\s*:?\s*[\w-]{4,}/gi
    let result='',start=0
    for (const hit of mirror.matchAll(contacts)) {
      result+=s.slice(start,hit.index)+'[已隐藏]'
      start=hit.index+hit[0].length
    }
    return result+s.slice(start)
  }
  function record(openid,wish,row,received) {
    const player=createHash('sha256').update('inbox:'+openid).digest('hex').slice(0,16)
    insert.run(received,player,redact(wish),row?.source??'failed',redact(row?.gift??''),redact(row?.reply??''))
  }
  function query({keyword='',player='',source='',from='',to='',page=1}={}) {
    const validDay=s=>s==='' || (typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s))
    if (!validDay(from) || !validDay(to) || (from && to && from>to)) throw new Problem('请检查起止日期')
    if (typeof keyword!=='string' || keyword.length>100 || typeof player!=='string' || !/^[a-f0-9]{0,16}$/i.test(player) ||
        !['','ai','template','generic','failed'].includes(source) || !Number.isSafeInteger(page) || page<1) throw new Problem('请检查收件箱筛选条件')
    const filters=[],args=[]
    function filter(condition,value) { filters.push(condition); args.push(value) }
    if (keyword.trim()) filter(`instr(lower(wish || char(10) || gift || char(10) || reply),lower(?))>0`,keyword.trim().normalize('NFC'))
    if (player) filter('player LIKE ?',player.toLowerCase()+'%')
    if (source) filter('source=?',source)
    if (from) filter('received>=?',from)
    if (to) filter('received<=?',to+' 23:59:59.999')
    const where=filters.length?' WHERE '+filters.join(' AND '):''
    const {total}=db.prepare('SELECT COUNT(*) AS total FROM inbox'+where).get(...args)
    const size=20,pages=Math.max(1,Math.ceil(total/size))
    page=Math.min(pages,page)
    const items=db.prepare('SELECT received,player,wish,source,gift,reply FROM inbox'+where+' ORDER BY received DESC,id DESC LIMIT ? OFFSET ?').all(...args,size,(page-1)*size)
    return {items,total,page,pages}
  }
  return {record,query,timestamp:()=>new Date(now()+8*3600000).toISOString().slice(0,23).replace('T',' ')}
}

function quota(file,now=Date.now) {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS usage (uid TEXT, day TEXT, n INTEGER, PRIMARY KEY(uid,day));`)
  const reserve = db.prepare(`INSERT INTO usage VALUES (?, ?, 1)
    ON CONFLICT(uid,day) DO UPDATE SET n=n+1 WHERE n<? RETURNING n`)
  const refund = db.prepare('UPDATE usage SET n=n-1 WHERE uid=? AND day=? AND n>0')
  let previous
  return {inbox:inboxStore(db,now),close:()=>db.close(), take(openid,cfg) {
    if (!cfg.limitEnabled) return {remaining:null,refund(){}}
    const uid=createHash('sha256').update(openid).digest('hex')
    const day=new Date(now()+8*3600000).toISOString().slice(0,10)
    if (previous!==day) { db.prepare('DELETE FROM usage WHERE day<?').run(day); previous=day }
    const hit=reserve.get(uid,day,cfg.dailyLimit)
    if (!hit) throw new Problem('今天的愿望已用完，北京时间零点再来吧',429)
    return {remaining:cfg.dailyLimit-hit.n,refund:()=>refund.run(uid,day)}
  }}
}
const examples=['我希望爸爸每天都不用加班啦','我想一夜暴富买下整条街','今年圣诞能不能下雪呀','想和小猫一起过冬','希望作业一眨眼就写完','想在月亮背面开一家面馆','希望妈妈别太累了','让我长高五厘米吧','我想吃不胖','想睡到自然醒啊','想要一套房子带院子','什么时候才能脱单','想和家人去旅行','我想存下钱','能不能让我考试及格','希望我的头发越来越多']
function replyExamples(wish,rows,related) {
  const query=subject(wish)
  const excluded=new Set(rows.filter(r=>subject(r.wish)===query).map(r=>compact(r.reply)))
  const pool=[]
  for (const {wish,gift,reply,generic} of rows) {
    const key=compact(reply)
    if (generic || excluded.has(key)) continue
    excluded.add(key)
    pool.push({wish,gift,reply})
  }
  const selected=pool.splice(0,1)
  const index=pool.findIndex(r=>r.reply===related.reply)
  if (index>=0) selected.push(...pool.splice(index,1))
  while (selected.length<5 && pool.length) {
    selected.push(...pool.splice(Math.floor(Math.random()*pool.length),1))
  }
  return selected
}
function service(lib,wx,ai,meter) {
  function local(wish) { return match(wish,lib.rows(),lib.config().threshold) }
  const checked = (openid,row)=>wx.pass(openid,row.gift+'。'+row.reply,'reply')
  async function deliver({code,wish}) {
    wish=text(wish,60)
    const openid=await wx.login(code)
    if (!await wx.pass(openid,wish)) throw new Problem('这个愿望没有通过审核，换个说法吧',422)
    const cfg=lib.config()
    const rows=lib.rows()
    const fallback=match(wish,rows,cfg.threshold)
    const slot=meter.take(openid,cfg)
    const received=meter.inbox.timestamp()
    let row
    try {
      const preferMatch=cfg.templateFirst && fallback.source==='template'
      if (cfg.aiEnabled && ai.ready && !preferMatch) {
        let candidate
        try { candidate=await ai.gift(wish,false,replyExamples(wish,rows,fallback),cfg.onlinePrompt) } catch { /* 不把上游返回值写进日志 */ }
        if (candidate && lib.config().aiEnabled && await checked(openid,candidate)) row=candidate
      }
      if (!row) {
        if (!await checked(openid,fallback)) throw new Problem('回信未通过检测，请稍后再试',503)
        row=fallback
      }
      const {gift,reply,icon,source}=row
      return {gift,reply,icon,source,remaining:slot.remaining}
    } catch (err) { slot.refund(); throw err }
    finally {
      try { meter.inbox.record(openid,wish,row,received) }
      catch { console.warn('[收件箱] 来信写入失败') }
    }
  }
  let generating=false
  async function generate({count,mode,topic=''}) {
    if (!Number.isInteger(count)||count<1||count>12||!['local','ai'].includes(mode)) throw new Problem('一次可生成 1 到 12 条愿望')
    topic=safeText(topic,24,0)
    if (mode==='local') {
      const pool=examples.slice()
      if (topic) pool.unshift('我希望'+topic)
      const items=[]
      for (let i=0;i<count;i++) {
        const idx=i===0 && topic ? 0 : Math.floor(Math.random()*pool.length)
        items.push(local(pool.splice(idx,1)[0]))
      }
      return {items,skipped:0}
    }
    if (!ai.ready) throw new Problem('请先配置 AI 服务',503)
    if (generating) throw new Problem('上一批仍在生成中',429)
    generating=true
    try {
      const model=ai.current ?? ai
      const reasons=[]
      const wishes=await model.wishes(count,topic,reason=>reasons.push(reason))
      const rows=lib.rows(),threshold=lib.config().threshold
      const items=[]
      for (let i=0;i<wishes.length;i+=3) {
        const batch=await Promise.allSettled(wishes.slice(i,i+3).map(w=>{
          const references=replyExamples(w,rows,match(w,rows,threshold))
          return model.gift(w,true,references)
        }))
        for (const r of batch) {
          if (r.status==='fulfilled') items.push(r.value)
          else reasons.push(r.reason instanceof Problem ? r.reason.message : '回信生成异常')
        }
      }
      return {items,skipped:count-items.length,reasons}
    } finally { generating=false }
  }
  let polishing=false
  async function polish(input) {
    const model=ai.current ?? ai
    if (!model.ready) throw new Problem('请先在云控设置中配置 AI 服务',503)
    if (polishing) throw new Problem('上一封还在润色中，请稍后再试',429)
    const instruction=text(typeof input.instruction==='string'?input.instruction.replace(/[\r\n]+/g,' '):'',300)
    const draft=template(input)
    const rows=lib.rows()
    const references=replyExamples(draft.wish,rows,match(draft.wish,rows,lib.config().threshold))
    polishing=true
    try {
      return await model.polish(draft,instruction,references)
    } finally { polishing=false }
  }
  return {deliver,generate,polish,inbox:input=>meter.inbox.query(input),preview:input=>({items:[local(text(input.wish,60))],skipped:0}),
    state:()=>({config:{onlinePrompt:replyStyle,...lib.config()},defaultOnlinePrompt:replyStyle,aiReady:ai.ready,ai:ai.settings?.(),wxReady:wx.ready,templates:lib.rows(),icons:icons.names,prompt:`【圣诞老人回信】\n${replyStyle}\n\n【模拟真人许愿】\n${prompt}`}),
    testAI:input=>ai.test(input),
    saveAI:input=>ai.save(input),
    add(input){lib.add(input);return {ok:true}},
    updateTemplate({original,draft}) {
      if (!draft) throw new Problem('请提供修改后的模板')
      return {templates:lib.change(original,draft)}
    },
    deleteTemplate({original}) { return {templates:lib.change(original,null)} },
    configure(input){
      if (input.aiEnabled && !ai.ready) throw new Problem('配置 AI 服务后才能开启线上生成')
      lib.setConfig(input);return {ok:true}
    }}
}
module.exports={quota,service}
