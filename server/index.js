'use strict'
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const {library,Problem} = require('./library')
const {wechat} = require('./providers')
const {aiSettings} = require('./ai-settings')
const {service,quota} = require('./service')

async function readBody(req) {
  if (req.method!=='POST' || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) throw new Problem('需要 JSON POST 请求',415)
  const parts=[]
  let length=0
  for await (const chunk of req) {
    length+=chunk.length
    if (length>8192) throw new Problem('请求过长',413)
    parts.push(chunk)
  }
  try {
    const data=JSON.parse(Buffer.concat(parts).toString())
    if (data && typeof data==='object' && !Array.isArray(data)) return data
  } catch {}
  throw new Problem('请求格式错误')
}
const staticFiles = new Map([['/','web/index.html'],['/style.css','web/style.css'],['/app.js','web/app.js'],['/icons.js','../js/icons.js']])
staticFiles.set('/play','web/play.html')
staticFiles.set('/play.css','web/play.css')
staticFiles.set('/play.js','web/play.js')
function gameModules() {
  const parts=['const modules = {}; const require = name => modules[name];']
  for (const name of ['icons','render','scene','main']) {
    const src=fs.readFileSync(path.join(__dirname,'../js',name+'.js'),'utf8')
    parts.push(`modules['./${name}']=(()=>{const module={};\n${src}\nreturn module.exports})()`)
  }
  return parts.join(';\n')+";\nnew modules['./main']();"
}
function server(api,workshop=false) {
  const admin=new Map([['/admin/generate',api.generate],['/admin/preview',api.preview],['/admin/templates',api.add],['/admin/config',api.configure],
    ['/admin/templates/update',api.updateTemplate],['/admin/templates/delete',api.deleteTemplate],['/admin/inbox',api.inbox],
    ['/admin/polish',api.polish],['/admin/ai/test',api.testAI],['/admin/ai/save',api.saveAI]])
  return http.createServer(async (req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
    res.setHeader('Content-Type','application/json; charset=utf-8')
    try {
      if (!workshop && req.url==='/api/wish') return res.end(JSON.stringify(await api.deliver(await readBody(req))))
      if (workshop) {
        const host=req.headers.host
        if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (req.headers.origin && req.headers.origin!=='http://'+host)) throw new Problem('仅限本机同源访问',403)
        if (req.method==='GET' && req.url==='/game.js') {
          res.setHeader('Content-Type','text/javascript; charset=utf-8')
          return res.end(gameModules())
        }
        if (req.method==='GET' && req.url==='/favicon.ico') { res.statusCode=204; return res.end() }
        if (req.method==='GET' && staticFiles.has(req.url)) {
          const file=staticFiles.get(req.url)
          const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(file)]
          const bytes=fs.readFileSync(path.join(__dirname,file))
          res.setHeader('Content-Type',mime+'; charset=utf-8')
          return res.end(bytes)
        }
        if (req.method==='GET' && req.url==='/admin/state') return res.end(JSON.stringify(api.state()))
        if (admin.has(req.url)) {
          if (req.headers['x-workshop']!=='1') throw new Problem('请从选稿室提交',403)
          const result=await admin.get(req.url)(await readBody(req))
          return res.end(JSON.stringify(result))
        }
      }
      throw new Problem('没有这个地址',404)
    } catch(err) {
      const known=err instanceof Problem
      res.statusCode=known?err.status:503
      res.end(JSON.stringify({error:known?err.message:'北极邮局暂时忙碌，请稍后重试'}))
    }
  })
}
if (require.main===module) {
  const env=process.env
  const lib=library(__dirname)
  lib.rows(); lib.config()
  const ai=aiSettings(path.join(__dirname,'ai.private.json'),env)
  const api=service(lib,wechat(env),ai,quota(path.join(__dirname,'usage.sqlite')))
  const port=Number(env.PORT||8787), studio=Number(env.STUDIO_PORT||8788)
  server(api).listen(port,'127.0.0.1',()=>console.log('游戏接口 http://127.0.0.1:'+port+'/api/wish'))
  server(api,true).listen(studio,'127.0.0.1',()=>console.log('本机选稿室 http://127.0.0.1:'+studio))
}
module.exports={server}
