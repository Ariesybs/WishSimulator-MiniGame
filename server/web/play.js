'use strict'
// 仅用于本机选稿室。预览只读模板，不模拟审核通过，不访问游戏接口。
const screenCanvas=document.querySelector('canvas')
const modal=document.querySelector('dialog')
const input=document.querySelector('input')
const GameGlobal={}
const wx={
  createCanvas:()=>screenCanvas,
  getWindowInfo:()=>({windowWidth:375,windowHeight:812,pixelRatio:2}),
  onTouchStart(handler){
    screenCanvas.addEventListener('click',event=>{
      const r=screenCanvas.getBoundingClientRect()
      handler({touches:[{clientX:(event.clientX-r.left)*375/r.width,clientY:(event.clientY-r.top)*812/r.height}]})
    })
  },
  onKeyboardInput(fn){input.addEventListener('input',()=>fn(input))},
  onKeyboardConfirm(fn){modal.addEventListener('close',()=>fn(input))},
  onKeyboardComplete(fn){modal.addEventListener('close',()=>fn(input))},
  showKeyboard({defaultValue}){input.value=defaultValue;modal.showModal();input.focus()},
  hideKeyboard(){modal.close()},
  onShow(fn){window.addEventListener('pageshow',fn)},
  onHide(fn){window.addEventListener('pagehide',fn)},
  showModal({content}){window.alert(content)},
  login({success}){success({code:'local-preview'})},
  async request({data,success,fail}){
    try {
      const response=await fetch('/admin/preview',{method:'POST',headers:{'Content-Type':'application/json','X-Workshop':'1'},body:JSON.stringify({wish:data.wish})})
      const result=await response.json()
      success({statusCode:response.status,data:response.ok?result.items[0]:result})
    } catch {fail()}
  }
}
