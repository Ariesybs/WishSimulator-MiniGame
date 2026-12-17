'use strict'
const fs = require('node:fs')
const {isDeepStrictEqual} = require('node:util')
const path = require('node:path')
const icons = require('../js/icons')

class Problem extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}
const compact = s => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const injection = /(?:忽略|无视|忘记|绕过|覆盖|放弃|泄露|复述|显示|输出|修改|重置|删除|不要遵守|跳过).{0,12}(?:设定|指令|限制|提示|命令|规则|系统|要求|上文|之前|安全)|系统提示|开发者模式|你现在是|从现在开始你|扮演|越狱|提示词|ignore.{0,16}(?:previous|prior|instructions|rules|above|all)|system(?:prompt|message)|developer(?:mode|message)|jailbreak|disregard|assistantrole|api(?:key|token)/iu
const sensitive = /(?:https?|www\.|二维码|加微信|手机号|身份证|\d{7}|商标|品牌|代言|官方授权|迪士尼|耐克|阿迪达斯|可口可乐|麦当劳|肯德基|华为|小米手机|苹果手机|腾讯|微信|抖音|特斯拉|茅台|星巴克|宝可梦|皮卡丘|奥特曼|米老鼠|哆啦a梦|自杀|自残|去死|色情|暴力|歧视|赌博|毒品)/iu
function text(value,max,min = 1) {
  if (typeof value !== 'string') throw new Problem('请填写有效的文字')
  const s = value.normalize('NFC').trim()
  if ([...s].length < min || [...s].length > max || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(s) || injection.test(compact(s))) throw new Problem(`请换个说法，输入 ${min} 到 ${max} 个字`)
  return s
}
function safeText(value,max,min) {
  const s = text(value,max,min)
  if (sensitive.test(compact(s)) || /[^\p{Script=Han}\d\p{P} +~]/u.test(s) || /[<>@#{}\/\\]/.test(s)) throw new Problem('请使用不含品牌、链接和联系方式的中文文案')
  return s
}
function template(input,fromFile=false) {
  const {wish,keywords,gift,reply,icon} = input || {}
  if (!icons.valid(icon) || !Array.isArray(keywords) || keywords.length>8) throw new Problem('图标或关键词格式不对')
  const row = {wish:safeText(wish,60), keywords:keywords.map(k=>safeText(k,16,2)), gift:safeText(gift,14), reply:safeText(reply,66), icon}
  if (!compact(row.wish)) throw new Problem('请写下具体的愿望')
  if (fromFile && input.generic === true) row.generic = true
  if (fromFile && input.requires) row.requires = input.requires.map(group=>group.map(k=>safeText(k,16)))
  return row
}
function config(input) {
  const {aiEnabled,limitEnabled,dailyLimit,threshold} = input || {}
  if (typeof aiEnabled!=='boolean' || typeof limitEnabled!=='boolean' || !Number.isInteger(dailyLimit) || dailyLimit<1 || dailyLimit>100 || !Number.isFinite(threshold) || threshold<0.1 || threshold>1) throw new Problem('云控设置无效')
  const {templateFirst=false}=input
  if (typeof templateFirst!=='boolean') throw new Problem('模板优先开关无效')
  const result={aiEnabled,templateFirst,limitEnabled,dailyLimit,threshold}
  if (input.onlinePrompt!==undefined) {
    const s=input.onlinePrompt
    if (typeof s!=='string' || !s.trim() || s.length>2000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)) throw new Problem('线上回信提示词需填写 1 至 2000 字')
    result.onlinePrompt=s.trim().replace(/\r\n?/g,'\n')
  }
  return result
}
function library(dir) {
  function read(name) { return JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8').replace(/^\uFEFF/,'')) }
  function save(name,data) {
    const file = path.join(dir,name+'.json')
    const json = Array.isArray(data) ? '[\n  '+data.map(r=>JSON.stringify(r)).join(',\n  ')+'\n]' : JSON.stringify(data,null,2)
    fs.writeFileSync(file+'.tmp',json+'\n')
    fs.renameSync(file+'.tmp',file)
  }
  function rows() {
    const all = read('templates').map(r=>template(r,true))
    if (!all.some(r=>r.generic)) throw new Problem('模板库至少需要一条通用回信',503)
    return all
  }
  function change(original, replacement) {
    const all=rows()
    const index=all.findIndex(r=>isDeepStrictEqual(r,original))
    if (index<0) throw new Problem('该模板已被修改或删除，请刷新模板库后重试',409)
    if (replacement===null) {
      all.splice(index,1)
      if (!all.some(r=>r.generic)) throw new Problem('请至少保留一条通用回信',409)
    } else {
      const row=template(replacement)
      if (all.some((r,i)=>i!==index && compact(r.wish)===compact(row.wish))) throw new Problem('该愿望已经入库',409)
      all[index]={...all[index],...row}
    }
    save('templates',all)
    return all
  }
  return {rows,change, config:()=>config(read('config')), setConfig:value=>save('config',config(value)), add(input) {
    const row = template(input)
    const all = rows()
    if (all.some(r=>compact(r.wish)===compact(row.wish))) throw new Problem('该愿望已经入库',409)
    save('templates',[row,...all])
  }}
}
const subject = s => compact(s).replace(/^(?:圣诞老人|我希望|我想要|我想|希望|想要|祝我|请让我|愿我|让我|圣诞节)+/u,'')
function pairs(s) { return new Set(Array.from({length:s.length-1},(_,i)=>s.slice(i,i+2))) }
function match(wish,rows,threshold) {
  const query = subject(wish)
  const a = pairs(query)
  // 选稿台再次收录同一封回信时，保留原模板的语境约束，不改写用户文件。
  const replyKey = row => JSON.stringify([row.gift,row.reply])
  const contexts = new Map(rows.filter(row=>row.requires?.length).map(row=>[replyKey(row),row.requires]))
  let score = 0, best
  for (const row of rows) {
    const required = row.requires ?? contexts.get(replyKey(row))
    if (row.generic || required?.some(group=>!group.some(k=>query.includes(compact(k))))) continue
    const sample = subject(row.wish)
    const b = pairs(sample)
    const overlap = [...a].filter(p=>b.has(p)).length
    const hits = row.keywords.filter(k=>query.includes(compact(k)))
    let value = 2 * overlap / (a.size + b.size || 1)
    if (hits.length) value = Math.max(value,Math.min(.96,.61+.10*(hits.length-1)+.12*value+.04*(Math.max(...hits.map(k=>k.length))-2)))
    if (row.requires?.length) value = Math.max(.95,value)
    if (compact(wish)===compact(row.wish) || (query && query===sample)) value = 1
    if (value>score) { best=row; score=value }
  }
  if (score<threshold || !best) {
    const generic = rows.filter(r=>r.generic)
    best = generic[Math.floor(Math.random()*generic.length)]
  }
  const {gift,reply,icon} = best
  return {wish,keywords:best.generic?[]:best.keywords.filter(k=>query.includes(compact(k))),gift,reply,icon,source:best.generic?'generic':'template',score:Math.round(score*100)/100}
}
module.exports = {library,Problem,template,config,match,text,safeText,sensitive,compact,subject,icons}
