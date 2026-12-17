const { scale, left, panelY } = require('./render');
const draw = require('./scene');

// 真机与提审使用已在微信后台登记的 HTTPS 地址。
const API = 'http://127.0.0.1:8787/api/wish';
function notify(content) {
  wx.showModal({title:'北极邮局',content,showCancel:false,confirmText:'知道啦'});
}
class Main {
  constructor() {
    this.phase = 'writing';
    this.wish = '';
    this.editing = false;
    this.lastDraw = 0;
    this.loop = this.loop.bind(this);
    wx.onTouchStart(event => {
      const t = event.touches[0];
      if (t) this.touch(t.clientX / scale - left, t.clientY / scale - panelY);
    });
    const update = event => {
      if (this.editing && typeof event.value === 'string') {
        this.wish = Array.from(event.value.replace(/[\r\n]/g,' ')).slice(0,60).join('');
      }
    };
    wx.onKeyboardInput(update);
    wx.onKeyboardConfirm(event => { update(event); this.closeKeyboard(); });
    wx.onKeyboardComplete(event => { update(event); this.editing = false; });
    wx.onHide(() => { cancelAnimationFrame(this.frame); this.closeKeyboard(); });
    wx.onShow(() => { cancelAnimationFrame(this.frame); this.loop(); });
    this.loop();
  }
  loop() {
    const now = Date.now();
    if (now - this.lastDraw >= 48) {
      draw(this, (now % 3600000) / 1000);
      this.lastDraw = now;
    }
    this.frame = requestAnimationFrame(this.loop);
  }
  closeKeyboard() {
    if (this.editing) { this.editing = false; wx.hideKeyboard(); }
  }
  edit() {
    this.editing = true;
    wx.showKeyboard({defaultValue:this.wish,maxLength:60,multiple:false,confirmHold:false,confirmType:'done',
      fail:() => { this.editing = false; notify('键盘没有打开，请重试。'); }});
  }
  touch(x,y) {
    if (this.phase==='sending') return;
    const button = x>=42 && x<=333 && y>=264 && y<=333;
    if (this.phase==='parcel') {
      if (button || (x>90 && x<285 && y>22 && y<215)) {
        this.phase = 'result';
        if (wx.vibrateShort) wx.vibrateShort({type:'light'});
      }
      return;
    }
    if (this.phase==='result') {
      if (button) {
        this.wish = '';
        this.phase = 'writing';
        this.receipt = null;
      }
      return;
    }
    if (x>=42 && x<=333 && y>=74 && y<=209) return this.edit();
    this.closeKeyboard();
    if (button) {
      if (!this.wish.trim()) return this.edit();
      this.send();
    }
  }
  send() {
    this.phase = 'sending';
    const fail = message => { this.phase = 'writing'; notify(message); };
    wx.login({timeout:8000,fail:() => fail('登录失败，请重试。'),success:({code}) => {
      if (!code) return fail('登录失败，请重试。');
      wx.request({url:API,method:'POST',timeout:40000,data:{code,wish:this.wish.trim()},
        fail:() => fail('北极邮局没有连上，请检查网络和服务地址。'),
        success:({statusCode,data}) => {
          if (statusCode!==200 || !data || !data.gift || !data.reply) {
            if (statusCode===429) this.remaining=0;
            return fail((data && data.error) || '驯鹿迷路了，请稍后再试。');
          }
          this.receipt = data;
          this.remaining = data.remaining;
          this.phase = 'parcel';
        }});
    }});
  }
}
module.exports = Main;
