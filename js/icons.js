// 小游戏与选稿室共用固定轮廓、调色板和原创像素图校验。
;(function () {
  const names = {letter:'信封', apple:'苹果', clock:'闹钟', coin:'金币', pig:'存钱罐', sock:'圣诞袜', heart:'爱心', star:'星星', pencil:'铅笔', globe:'地球仪', house:'姜饼屋', cat:'小猫', bear:'小熊', flyingDog:'飞狗', cloud:'云朵', cup:'马克杯', box:'礼物盒', cookie:'饼干'}
  const sprites = {
    flyingDog:'..kk......../.kwwk......./.kwwwk.kkk../..kswwkoooyk/.kkwwkoofofk/koykkkookffk/.koyyykoffkk/kooyyykrkkk./.kkffkkffk../kffkk..kk.../.kk........./............',
    bear:'.kkk....kkk./kookkkkkkook/kppooooooppk/.kooooooook./.kooooooook./kookooookook/kopoffffopok/kooffkkffook/.koffffffok./..kooooook../...kkkkkk.../............',
    letter:'............ /............ /kkkkkkkkkkkk/kwxffffffffk/kfkwffffwkfk/kffkkwwkkffk/kfffrkkrfffk/kffkrrrrkffk/kfkfrrrffkfk/ksffffffffsk/kkkkkkkkkkkk/............',
    apple:'.......kk.../....kkkggk../.....k.kk.../..kkk.kkkk../.krrrkrrrrk./krwwrrrrrrdk/krwrrrrrrrdk/krrrrrrrrddk/.krrrrrrddk./.krrrrrdddk./..kdddkddk../...kkk.kk...',
    clock:'..kk....kk../.krrk..krrk./krrkkkkkkrrk/.kkwffffwkk./.kwffkfffwk./.kfffkffffk./.kfffkkkffk./.kwffffffwk./.kkwffffwkk./..kkkkkkkk../..kk....kk../............',
    coin:'....kkkk..../..kkyyyykk../.kyyffffyyk./.kyfoooofyk./kyfooyyoofyk/kyfooyyoofok/kyfooyyoofok/kyfooyyoofok/.kyfoooofok./.koyffffyok./..kkoyyokk../....kkkk....',
    pig:'..kk....kk../..krkkkkrk../..kppppppk../.kppkkkkppk./kppppppppppk/kppkppppkppk/kppprrrrpppk/kpprkrrkrppk/.kpprrrrppk./..kppppppk../..krrkkrrk../..kkk..kkk..',
    sock:'....kkkkkkk./....kwwwwwk./....ksswwwk./....kkkkkkk./.....krrrdk./.....krryyk./..kkkrryyyk./.kwwrrrryyk./kwwwrrrrrdk./kwwwrrrddk../.kssddkkk.../..kkkk......',
    heart:'............ /..kkk..kkk../.krrrkkrrrk./krwwrrrrrrrk/krwrrrrrrrrk/krrrrrrrrrdk/.krrrrrrrdk./..krrrrrdk../...krrrdk.../....krdk..../.....kk...../............',
    star:'.....kk...../....kyyk..../....kyyk..../.kkkyyyykkk./kyywfyyyyyyk/.kywyyyyyok./..kyyyyyok../..kyyyyyok../.kyyykkyyok./.kykk..kkok./.kk......kk./............',
    pencil:'.........kk./........kprk/.......kpppk/......kwspk./.....koywk../....koyyk.../...koyyk..../..koyyk...../.kffyk....../.kffk......./kkfk......../kk..........',
    globe:'....kkkk..../..kkbbbbkk../.kbgggbbbbk./.kggggbbbkk./kbbggbbgggbk/kbbbbggggbbk/.kbbbbbggbk./.kkbbbbbbkk./..kkkkkkkk../.....kyk..../...kkyyykk../...kkkkkkk..',
    house:'.....kk...../....kwwk.kk./...kwyykwok./..kwyooykwk./.kwyooyooyk./kwyooooooywk/.kywwyywwyk./.kowboowbok./.kyyykkyyyk./.koykddkyok./.kyykdykyyk./kkkkkkkkkkkk',
    cat:'..k......k../.kok....kok./.kyokkkkoyk./.kyyywyyyyk./kyyywwwyyyyk/kykywwwykyyk/kppwwrrwwppk/kywwwkkwwwyk/.kywwwwwwyk./..kkkyykkk../..kwkkkkwk../..kk....kk..',
    cloud:'............ /............ /....kkk...../...kwwwkkk../..kwwwwwswk./.kkwwwwwwwk./kwwwwwwwwwwk/kwwwwwwwwwsk/ksswwwwssssk/.kkkkkkkkkk./............ /............',
    cup:'...s..s...../..w....w..../...s..s...../.kkkkkkkk.../.kffffffkkk./.kgrrgrrgkwk/.kgrrrrggkgk/.kggyrgggkkk/.kgggggggk../..kgggggk.../..kkkkkkk.../............',
    box:'..kk....kk../.kyykkkk yy k./.koyykk yyok./..kkoyyokk../kkkkkkkkkkkk/krrrryyrrrrk/kddddyyddddk/.krrryyrrrk./.krwryyrrdk./.krrryyrrdk./.kdddyydddk./.kkkkkkkkkk.',
    cookie:'....kkkk..../..kkyyyykk../.kyydyyyyyk./.kydyyyykyk./kyyyooyyyyyk/kykyyyydyyok/kyyykyyyyyok/kyyyyyyykdok/.koyyydyyok./.kookyyyook./..kkooookk../....kkkk....'
  }
  const colors = {k:'#35283d',w:'#fffdf2',s:'#b2d2dc',f:'#ffeaba',r:'#ee493d',d:'#a93247',o:'#be6637',y:'#ffbe3b',g:'#209579',b:'#5eaef3',p:'#ff9ca2'}
  const tones = {berry:'#ed4953',mint:'#45cba4',gold:'#ffbf40',ice:'#66bdff',lilac:'#be94ff'}
  const marks = ['spark','snow','heart']
  function valid(icon) {
    const own = (obj,key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj,key)
    if (icon && Array.isArray(icon.pixels) && Object.keys(icon).length === 1) {
      return icon.pixels.length === 12 && icon.pixels.every(row => typeof row === 'string' && /^[.kwsfrdoygbp]{12}$/.test(row)) && /[kwsfrdoygbp]/.test(icon.pixels.join(''))
    }
    return own(names,icon) || !!(icon && typeof icon === 'object' && Object.keys(icon).length === 3 && own(names,icon.base) && own(tones,icon.tone) && marks.indexOf(icon.mark) >= 0)
  }
  function draw(ctx,icon,x,y,size) {
    if (!valid(icon)) icon = 'box'
    const base = icon.base || icon
    const grid = icon.pixels || sprites[base].replace(/ /g,'').split('/')
    const unit = size / 16
    function dot(i,j,c) {
      ctx.fillStyle = c
      ctx.fillRect(Math.round(x+i*unit),Math.round(y+j*unit),Math.ceil(unit),Math.ceil(unit))
    }
    grid.forEach((row,j) => row.split('').forEach((p,i) => {
      if (colors[p]) dot(i+2,j+2,icon.tone && 'rygbp'.indexOf(p)>=0 ? tones[icon.tone] : colors[p])
    }))
    if (icon.mark) {
      const pattern = {spark:['..x..','..x..','xxxxx','..x..','..x..'],snow:['x.x.x','.xxx.','xxxxx','.xxx.','x.x.x'],heart:['.x.x.','xxxxx','xxxxx','.xxx.','..x..']}
      pattern[icon.mark].forEach((row,j)=>row.split('').forEach((p,i)=>{
        if (p==='x') dot(11+i,j,icon.mark==='heart'?colors.r:icon.mark==='snow'?colors.b:colors.y)
      }))
    }
  }
  const api = {names,draw,valid}
  if (typeof module !== 'undefined') module.exports = api
  else window.WishIcons = api
})()
