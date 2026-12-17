const { ctx, W, H, left, top, panelY } = require('./render');
const icons = require('./icons');
const ink = '#271c39', cream = '#fff5d8', gold = '#ffcc55', red = '#e34436';
const mid = 187.5;
function rect(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h));
}
function slab(x, y, w, h, color, cut = 5) {
  rect(x + cut, y, w - 2 * cut, h, color);
  rect(x, y + cut, w, h - cut * 2, color);
}
function frame(x, y, w, h, color, edge = ink) {
  slab(x, y, w, h, edge, 6);
  slab(x + 3, y + 3, w - 6, h - 6, color, 4);
}
function label(value, x, y, size, color = ink, align = 'center', bold = true) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}
function paragraph(text, x, y, width, size, spacing, color) {
  ctx.font = `${size}px sans-serif`;
  let line = '';
  Array.from(text).forEach(ch => {
    if (ctx.measureText(line + ch).width > width) {
      label(line, x, y, size, color, 'left', false);
      y += spacing;
      line = '';
    }
    line += ch;
  });
  label(line, x, y, size, color, 'left', false);
}
function spark(x, y, s, color) {
  rect(x - s, y, 2 * s + 2, 2, color);
  rect(x, y - s, 2, 2 * s + 2, color);
}
function pine(x, ground, u, lit) {
  rect(x - 2*u, ground - 9*u, 4*u, 9*u, '#422d48');
  for (let i = 2; i >= 0; i--) {
    const y = ground - (25 - i*6)*u;
    for (let j = 0; j < 5; j++) {
      const r = (j + i + 1)*u;
      rect(x-r, y+j*u*2, 2*r, 2*u, j<2 ? '#ccf4ee' : j===4 ? '#115263' : '#167567');
    }
    if (lit) {
      rect(x-(i+1)*u, y+5*u, u*1.4, u*1.4, i===1 ? red : gold);
      rect(x+2*u, y+7*u, u*1.4, u*1.4, i===1 ? gold : red);
    }
  }
  if (lit) icons.draw(ctx,'star',x-14,ground-25*u-19,28);
}
const santa = [
  '..........kkkkkk.......',
  '........kkrrrrrrkk.....',
  '.......krrrhhrrrrrkk...',
  '......krrhhrrrrdrrrdk..',
  '.....krrrrrrrrrrdkwwk..',
  '....krrrrrrrrrrrrkwwk..',
  '...kkkkkkkkkkkkkkkss...',
  '..kwwwwwwwwwwwwwwwk....',
  '..ksssssssssssssssk....',
  '...kwwpppppppppwwk.....',
  '...kwpwwpppppwwpwk.....',
  '...kwppkpppppkppwk.....',
  '..kwwppkpphhpkppwwk....',
  '..kwwoopprrrpp oowwk....',
  '..kwwwwwwpppwwwwwwk....',
  '...kwwwwwkkkwwwwwk.....',
  '..krkwwwwwkwwwwwkrk....',
  '.krrrkwwwwwwwwwkrrrk...',
  'krrrdrksswwwsskrdrrrk..',
  'kwwwkrrkkssskkrrkwwwk..',
  'kgggkrrrrkkkrrrrkgggk..',
  '.kggkrrrkyyykrrrkggk...',
  '..kkkkkkkykykkkkkkk....',
  '....krrrkyyykrrrk......'
].map(line => line.replace(/ /g, ''));
const paint = {k:ink,r:red,d:'#aa2840',h:'#ff9572',w:'#fffcdf',s:'#c7dce4',p:'#ffbe86',o:'#ff816f',g:'#198668',y:gold};
function landscape(time) {
  const y = panelY;
  rect(-left, 0, W, H, '#172843');
  rect(-left, y*.47, W, H, '#203958');
  rect(-left, y*.64, W, H, '#285272');
  rect(-left, y*.78, W, H, '#37758a');
  for (let i = 0; i < 10; i++) pine(i*W/9-left, y+9, 2+i%2, false);
  rect(-left, y-15, W, H-y+15, '#9fcbd4');
  rect(-left, y-15, W, 26, '#e8fbf5');
  for (let i = 0; i < 17; i++) rect(i*W/16-left, y-21+(i%3)*3, W/15, 12, '#e8fbf5');
  pine(64, y-5, Math.min(5,(y-top-86)/26), true);
  pine(312, y-6, Math.min(5.7,(y-top-80)/26), true);
  for (let i = 0; i < 65; i++) {
    const x = (i*83+Math.sin(time+i)*6+W)%W-left;
    const sy = (i*47+time*(12+i%7*3))%H;
    if (i%13===0) spark(x,sy,3,cream);
    else rect(x,sy,2+i%2,2+i%2,i%3 ? '#bcdfed' : '#fff');
  }
  const u = Math.min(8, Math.floor((y-top-65)/23));
  const bob = Math.floor(Math.sin(time*2.8)*2);
  santa.forEach((row,j) => Array.from(row).forEach((p,i) => {
    if (paint[p]) rect(mid+(i-10.5)*u,y-(23-j)*u+bob,u,u,paint[p]);
  }));
  icons.draw(ctx,'box',79,y-46,53);
  icons.draw(ctx,'letter',242,y-43,49);
  label('N O R T H   P O L E   •   1 2 / 2 5',mid,top,11,gold);
  label('圣诞许愿模拟器',mid,top+39,32,ink);
  label('圣诞许愿模拟器',mid,top+35,32,cream);
  spark(48,top+34,6,gold);
  spark(325,top+34,6,gold);
}
function button(text,green) {
  slab(42,273,291,59,ink);
  frame(42,269,291,57,green ? '#137462' : '#cb392e');
  rect(51,273,273,3,green ? '#58b59b' : '#ff8560');
  label(text,mid,298,19,cream);
  spark(65,297,4,gold);
  spark(308,297,4,gold);
}
function decorate() {
  slab(18,7,339,348,'#243a50');
  frame(18,0,339,348,cream);
  for (let i=0;i<21;i++) {
    rect(31+i*15,10,10,5,i%2 ? '#218374' : red);
    rect(31+i*15,334,10,4,i%2 ? red : '#218374');
  }
}
function draw(state, time) {
  ctx.save();
  ctx.translate(left,0);
  landscape(time);
  ctx.translate(0,panelY);
  decorate();
  const {phase,wish,receipt,remaining} = state;
  if (phase==='writing') {
    label('亲爱的圣诞老人，',44,49,20,ink,'left');
    icons.draw(ctx,'letter',286,25,43);
    frame(42,74,291,135,'#fffcf0','#dfbd8a');
    if (!wish) {
      icons.draw(ctx,'pencil',54,87,28);
      label('点这里写下你的愿望',85,102,16,'#856d5b','left',false);
      label('比如，想一夜暴富又不用上班',57,134,14,'#927660','left',false);
    } else paragraph(wish,56,96,261,15,23,ink);
    label(`${Array.from(wish).length} / 60`,319,191,12,'#856d5b','right');
    label('别写姓名、电话等隐私信息',44,237,12,'#826454','left',false);
    button('把愿望寄到北极');
  } else if (phase==='result') {
    icons.draw(ctx,receipt.icon,mid-44,21,88);
    label(receipt.gift,mid,123,20,'#a3342b');
    rect(43,145,289,2,'#e5c391');
    paragraph(receipt.reply,46,166,283,15,21,ink);
    label(receipt.source==='ai' ? 'AI 生成 · 仅供娱乐' : '—— 圣诞老人',325,249,12,'#966244','right');
    button('再许一个愿望',true);
  } else {
    const sending = phase==='sending';
    const icon = sending ? 'letter' : 'box';
    icons.draw(ctx,icon,mid-77,40+Math.sin(time*4)*6,154);
    label(sending ? '驯鹿正在送信…' : '你的圣诞包裹到了！',mid,212,20);
    button(sending ? '等待回信' : '拆开礼物',true);
  }
  const footer = remaining == null ? '圣诞老人保留理解错愿望的权利' : `今天还可以许愿 ${remaining} 次`;
  label(footer,mid,376,13,'#29465a');
  ctx.restore();
}
module.exports = draw;
