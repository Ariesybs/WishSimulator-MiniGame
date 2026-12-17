'use strict'
const fs = require('node:fs')
const {randomUUID} = require('node:crypto')
const {Problem} = require('./library')
const {aiService} = require('./providers')

const presets={
  qwen:{url:'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',model:'qwen-plus'},
  deepseek:{url:'https://api.deepseek.com/chat/completions',model:'deepseek-v4-flash'},
  custom:{url:'',model:''}
}
function validate(input,previous) {
  const {provider,temperature,maxTokens}=input
  if (typeof provider!=='string' || !Object.hasOwn(presets,provider)) throw new Problem('请选择 AI 服务商')
  const url=typeof input.url==='string' ? input.url.trim() : ''
  const endpoint=URL.parse(url)
  if (!endpoint || !/^https:\/\//i.test(url) || url.length>1024 || /[\s\\?#@{}]/.test(url) || endpoint.username || endpoint.password) {
    throw new Problem('请填写完整的 HTTPS 接口地址，不含账号、密钥或查询参数')
  }
  const model=typeof input.model==='string' ? input.model.trim() : ''
  if (!/^[^\s\p{C}]{1,160}$/u.test(model)) throw new Problem('请填写有效的模型名称')
  if (!Number.isFinite(temperature) || temperature<0 || temperature>2) throw new Problem('Temperature 范围为 0–2')
  if (!Number.isInteger(maxTokens) || maxTokens<128 || maxTokens>8192) throw new Problem('输出上限应为 128–8192 的整数')
  if (input.key!=null && typeof input.key!=='string') throw new Problem('请检查 API Key 格式')
  let key=input.key?.trim()
  if (!key && previous?.key) {
    if (provider!==previous.provider || url!==previous.url) throw new Problem('更换服务商或接口地址后，请重新填写 API Key')
    key=previous.key
  }
  if (!key || !/^[!-~]{1,2048}$/.test(key)) throw new Problem('请填写有效的 API Key')
  if (key.length>=8 && (url.includes(key) || model.includes(key))) throw new Problem('密钥只能填写在 API Key 栏')
  return {provider,url,model,temperature,maxTokens,key}
}
function aiSettings(file,env,send) {
  const defaults={provider:'qwen',...presets.qwen,temperature:0.9,maxTokens:1500}
  function load() {
    if (fs.existsSync(file)) {
      try { return validate(JSON.parse(fs.readFileSync(file,'utf8'))) }
      catch { console.warn('AI 配置读取失败，请在云控设置中重新配置'); return defaults }
    }
    if (!env.AI_URL && !env.AI_MODEL && !env.AI_KEY) return defaults
    try { return validate({...defaults,provider:'custom',url:env.AI_URL,model:env.AI_MODEL,key:env.AI_KEY}) }
    catch { return defaults }
  }
  const create=cfg=>aiService({...cfg,AI_URL:cfg.url,AI_MODEL:cfg.model,AI_KEY:cfg.key},send)
  let config=load(), current=create(config), saving=false
  function settings() {
    const {provider,url,model,temperature,maxTokens}=config
    return {provider,url,model,temperature,maxTokens,presets}
  }
  async function test(input) {
    const candidate=create(validate(input,config))
    await candidate.test()
    return {ok:true}
  }
  async function save(input) {
    if (saving) throw new Problem('正在保存 AI 设置，请稍后再试',409)
    const next=validate(input,config), candidate=create(next)
    saving=true
    try {
      await candidate.test()
      const tmp=file+'.'+randomUUID()+'.tmp'
      try {
        fs.writeFileSync(tmp,JSON.stringify(next),{mode:0o600,flag:'wx',flush:true})
        fs.renameSync(tmp,file)
      } catch {
        fs.rmSync(tmp,{force:true})
        throw new Problem('AI 配置写入失败，请检查服务端目录权限',503)
      }
      config=next
      current=candidate
      return {aiReady:current.ready,ai:settings()}
    } finally { saving=false }
  }
  return {settings,test,save,get current(){return current},get ready(){return current.ready},gift:(...args)=>current.gift(...args)}
}
module.exports={aiSettings}
