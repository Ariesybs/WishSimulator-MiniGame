'use strict'

const $ = id => document.getElementById(id)
const nav = document.querySelectorAll('nav button')
const key = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const letters = text => Array.from(text.normalize('NFKC')).length
let state
let candidates = []
let editing = null
let busy = false
let savingConfig = false
let trialDirty = false
let editorDirty = false

// A snowy post office, drawn on a 190 × 40 pixel grid.
function paintVillage() {
  const ctx = $('village').getContext('2d')
  const snow = '#fffbeb', shade = '#b9d9c9', dark = '#092e29', gold = '#ffd165'
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  for (let i = 0; i < 64; i++) rect((i * 43) % 190, (i * i * 3 + 7 * i) % 37, 1, 1, shade)
  for (const [x, y] of [[19, 15], [42, 4], [82, 10], [147, 6], [183, 17]]) {
    rect(x, y - 2, 1, 5, gold)
    rect(x - 2, y, 5, 1, gold)
  }
  for (let i = 0; i < 19; i++) rect(i * 10, 38 - Math.round(2 * Math.sin(i * 1.3)), 10, 5, snow)
  function fir(x, bottom, size) {
    rect(x - 1, bottom - 6, 3, 7, dark)
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < size + i; j++) {
        const y = bottom - 4 * size + i * size + j * 2
        rect(x - j, y, j * 2 + 1, 2, j < size / 2 ? snow : j < size / 2 + 1 ? shade : dark)
      }
    }
  }
  fir(30, 38, 4); fir(47, 37, 7); fir(62, 38, 5); fir(159, 37, 8); fir(174, 38, 5)
  const red = '#d44d34', brick = '#8b362a'
  rect(125, 8, 6, 14, brick); rect(124, 7, 8, 3, snow)
  rect(127, 4, 5, 2, shade); rect(131, 2, 5, 2, shade); rect(135, 0, 4, 2, shade)
  rect(95, 21, 45, 17, dark); rect(97, 22, 41, 15, red); rect(117, 22, 21, 15, brick)
  for (let i = 0; i < 8; i++) {
    const x = 106 - 2 * i, y = 7 + 2 * i
    rect(x, y, 23 + 4 * i, 3, i < 2 ? snow : shade)
    rect(x + 2, y + 2, 2 + 4 * i, 3, dark)
    rect(x, y, 4, 2, snow); rect(x + 5 + 4 * i, y, 4, 2, snow)
    if (i > 1) rect(x + 4, y + 2, 4 * i - 2, 3, red)
  }
  for (const x of [99, 112, 120, 130]) {
    rect(x, 26, 7, 8, dark); rect(x + 1, 27, 5, 6, gold)
    rect(x + 3, 27, 1, 6, brick); rect(x, 29, 7, 1, brick); rect(x, 34, 7, 1, snow)
  }
  rect(106, 26, 6, 12, dark); rect(110, 32, 1, 1, gold)
  rect(106, 16, 5, 4, gold); rect(105, 17, 7, 2, gold)
  rect(81, 31, 8, 7, snow); rect(82, 25, 6, 6, snow)
  rect(80, 24, 10, 1, dark); rect(82, 21, 6, 3, dark)
  rect(83, 27, 1, 1, dark); rect(86, 27, 1, 1, dark); rect(85, 28, 3, 1, gold)
  rect(81, 30, 8, 2, red); rect(87, 32, 2, 3, red)
}

async function request(route, data) {
  const options = data ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Workshop': '1' },
    body: JSON.stringify(data)
  } : {}
  let response, result
  try {
    response = await fetch('/admin/' + route, { ...options, mode: 'same-origin', redirect: 'error' })
    result = await response.json()
  } catch {
    throw new Error('未收到有效响应，请检查本机服务。如果正在保存，请先确认是否已经写入。')
  }
  if (!response.ok) throw new Error(result.error || '操作失败，请稍后重试。')
  return result
}

function note(node, message = '', error = false) {
  node.textContent = message
  node.classList.toggle('error', error)
  node.hidden = !message
}

function navigate(selected) {
  for (const button of nav) {
    $(button.getAttribute('aria-controls')).hidden = button !== selected
    if (button === selected) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  }
  if (!$('library').hidden) showLibrary()
  if (!$('inbox').hidden) loadInbox()
}

const filters = $('inbox-filters')
let inboxRequest = 0
let inboxPage = 1
let inboxFilters = {}

function incomingLetter(item) {
  const node = $('incoming').content.firstElementChild.cloneNode(true)
  const find = name => node.querySelector('.' + name)
  find('received').textContent = item.received.slice(0, 19)
  find('player').textContent = item.player
  find('player').addEventListener('click', () => {
    filters.elements.player.value = item.player
    loadInbox()
    filters.scrollIntoView({ block: 'start' })
  })
  find('origin').classList.add(item.source)
  find('origin').textContent = filters.elements.source.querySelector(`[value="${item.source}"]`).textContent
  find('wish').textContent = item.wish
  find('gift').textContent = item.gift
  find('reply').textContent = item.reply || '回信未能发出，本次不计入每日次数。'
  return node
}

async function loadInbox(page = 1, query = Object.fromEntries(new FormData(filters))) {
  const requestId = ++inboxRequest
  const list = $('inbox-list')
  const status = $('inbox-note')
  query.player = query.player.trim()
  query.keyword = query.keyword.trim()
  note(status, '正在查询来信…')
  $('inbox-pages').hidden = true
  $('inbox-total').textContent = ''
  list.replaceChildren()
  try {
    const result = await request('inbox', { ...query, page })
    if (requestId !== inboxRequest) return
    list.replaceChildren(...result.items.map(incomingLetter))
    inboxFilters = query
    inboxPage = result.page
    $('inbox-total').textContent = `${result.total} 封`
    $('inbox-page').textContent = `第 ${result.page} / ${result.pages} 页`
    $('inbox-prev').disabled = result.page === 1
    $('inbox-next').disabled = result.page === result.pages
    $('inbox-pages').hidden = result.pages <= 1
    const empty = Object.values(query).some(Boolean) ? '没有符合条件的来信，试试放宽筛选条件。' : '还没有玩家来信。新愿望通过审核后会出现在这里。'
    note(status, result.total ? '' : empty)
  } catch (error) {
    if (requestId === inboxRequest) note(status, error.message, true)
  }
}
filters.addEventListener('submit', event => {
  event.preventDefault()
  loadInbox()
})
$('inbox-clear').addEventListener('click', () => {
  filters.reset()
  loadInbox()
})
$('inbox-refresh').addEventListener('click', () => loadInbox())
for (const [id, step] of [['inbox-prev', -1], ['inbox-next', 1]]) {
  $(id).addEventListener('click', () => {
    loadInbox(inboxPage + step, inboxFilters)
    filters.scrollIntoView({ block: 'start' })
  })
}

function draw(canvas, icon) {
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  window.WishIcons.draw(ctx, icon, 0, 0, canvas.width)
}

const exists = item => state.templates.some(entry => key(entry.wish) === key(item.wish))

function card(item, index, inLibrary) {
  const node = $('card').content.firstElementChild.cloneNode(true)
  const find = name => node.querySelector('.' + name)
  const source = inLibrary ? (item.generic ? 'generic' : 'template') : item.source
  const types = { ai: 'AI 生成', generic: '通用回信', template: inLibrary ? '愿望模板' : '模板匹配' }
  find('serial').textContent = 'NO. ' + String(index + 1).padStart(2, '0')
  find('origin').classList.add(source)
  find('origin').textContent = types[source]
  if (!inLibrary && source !== 'ai' && !item.edited) {
    find('origin').textContent += ` · ${Math.round(item.score * 100)}%`
    find('origin').title = '匹配分低于阈值时会使用通用回信'
  }
  find('flag').textContent = item.edited ? '已暂存' : ''
  if (!item.edited && item.notes?.length) note(find('card-note'), item.notes.join('。') + '。')
  for (const prop of ['wish', 'gift', 'reply']) find(prop).textContent = item[prop]
  draw(node.querySelector('canvas'), item.icon)
  for (const word of item.keywords) {
    const tag = document.createElement('span')
    tag.textContent = word
    find('keywords').append(tag)
  }
  const title = document.createElement('button')
  title.type = 'button'
  title.className = 'open-letter'
  title.textContent = item.wish
  title.title = inLibrary ? '编辑或润色此模板' : '编辑或润色这封来信'
  find('wish').replaceChildren(title)
  const edit = () => openEditor(item, inLibrary)
  title.addEventListener('click', edit)
  find('edit').addEventListener('click', edit)
  const add = find('add')
  if (inLibrary) {
    find('edit').textContent = '编辑 / 润色'
    add.className = 'error'
    add.textContent = '删除'
    add.addEventListener('click', () => deleteTemplate(item, find('card-note')))
  } else {
    const saved = exists(item)
    add.disabled = saved
    if (saved) {
      add.textContent = '愿望已入库'
      if (item.edited) note(find('card-note'), '此愿望已经存在，不能覆盖原模板。请修改愿望后再入库。', true)
    }
    add.addEventListener('click', () => addTemplate(item, add, find('card-note')))
  }
  return node
}

function showCandidates(focusItem) {
  $('amount').textContent = candidates.length
  $('candidates').replaceChildren(...candidates.map((entry, index) => card(entry, index, false)))
  if (focusItem) {
    const current = $('candidates').children[candidates.indexOf(focusItem)]
    current.querySelector('.edit').focus({ preventScroll: true })
    current.scrollIntoView({ block: 'nearest' })
  }
}

function showLibrary() {
  const query = $('search').value.trim().normalize('NFKC').toLowerCase()
  const visible = state.templates.filter(t => [t.wish, t.gift, t.reply, ...t.keywords].some(s => s.normalize('NFKC').toLowerCase().includes(query)))
  $('matches').textContent = visible.length
  $('catalog').replaceChildren(...visible.map((entry, index) => card(entry, index, true)))
  if (!visible.length) $('catalog').textContent = query ? '没有匹配的模板，试试其他关键词。' : '模板库还是空的。'
}

// Keep a batch stable while a write or replacement is in flight.
function lock(value) {
  busy = value
  $('controls').disabled = value
  $('write').disabled = value
  $('candidates').inert = value
  $('catalog').inert = value
}

async function changeTemplate(action, original, draft) {
  lock(true)
  note($('library-note'))
  try {
    const { templates } = await request('templates/' + action, { original, draft })
    state.templates = templates
    $('total').textContent = templates.length
    showLibrary()
    showCandidates()
    note($('library-note'), draft ? `已保存「${draft.wish}」。` : `已删除「${original.wish}」。`)
  } finally { lock(false) }
}

async function deleteTemplate(item, status) {
  if (busy || !window.confirm(`确认删除模板「${item.wish}」？删除后无法撤销。`)) return
  try { await changeTemplate('delete', item) }
  catch (error) { note(status, error.message, true) }
}

async function addTemplate(item, button, status) {
  if (busy || exists(item)) return
  const { wish, keywords, gift, reply, icon } = item
  const payload = { wish, keywords, gift, reply, icon }
  lock(true)
  button.textContent = '正在入库…'
  note(status)
  try {
    await request('templates', payload)
    state.templates.unshift(payload)
    $('total').textContent = state.templates.length
    item.edited = item.manual = false
    if (!$('library').hidden) showLibrary()
    lock(false)
    showCandidates(!$('desk').hidden && item)
    note($('candidates').children[candidates.indexOf(item)].querySelector('.card-note'), '已加入模板库。')
  } catch (error) {
    button.textContent = '＋ 加入模板库'
    note(status, error.message, true)
  } finally { lock(false) }
}

function updateMode() {
  const ai = $('ai-mode').checked
  $('mode-note').textContent = ai ? '模拟真人许愿并生成礼物和回信，独立于线上 AI 开关。'
    : '本地从样例中抽取愿望，主题只用于第一封。' + (state.aiReady ? '' : 'AI 未配置。')
}

function updateCount() {
  $('minus').disabled = $('count').valueAsNumber <= 1
  $('plus').disabled = $('count').valueAsNumber >= 12
}

const dirtyBatch = () => candidates.some(item => item.edited || item.manual)
async function generate() {
  if (busy) return
  if (dirtyBatch() && !window.confirm('生成新一批会替换当前来信，包括未入库的试写和修改。确定要替换吗？')) return
  const mode = $('batch').elements.mode.value
  const count = $('count').valueAsNumber
  const topic = $('topic').value.trim()
  lock(true)
  $('generate').querySelector('span').textContent = '生成中…'
  note($('batch-note'), mode === 'ai' ? '正在模拟许愿和准备礼物，请稍候…' : '')
  try {
    const { items, skipped, reasons = [] } = await request('generate', { mode, count, topic })
    const counts = new Map()
    for (const reason of reasons) counts.set(reason, (counts.get(reason) || 0) + 1)
    const details = Array.from(counts, ([reason, n]) => `${reason} ${n} 封`).join('，')
    const repaired = items.filter(item => item.notes?.length).length
    const summary = [`收到 ${items.length} 封`]
    if (repaired) summary.push(`其中 ${repaired} 封已修复图标或关键词，请检查卡片`)
    if (skipped) summary.push(`跳过 ${skipped} 封${details ? `（${details}）` : ''}`)
    if (!items.length) summary.push('原候选已保留，请重试')
    note($('batch-note'), skipped || repaired ? summary.join('。') + '。' : '', !items.length)
    if (!items.length) return
    candidates = items
    showCandidates()
  } catch (error) { note($('batch-note'), error.message, true) }
  finally {
    $('generate').querySelector('span').textContent = '生成一批'
    lock(false)
  }
}

$('batch').addEventListener('submit', event => { event.preventDefault(); generate() })
$('count').addEventListener('input', updateCount)
$('plus').addEventListener('click', () => { $('count').stepUp(); updateCount() })
$('minus').addEventListener('click', () => { $('count').stepDown(); updateCount() })
for (const radio of $('batch').elements.mode) radio.addEventListener('change', updateMode)
$('show-prompt').addEventListener('click', () => $('prompt-dialog').showModal())
$('search').addEventListener('input', showLibrary)

$('write').addEventListener('click', () => {
  note($('trial-note'))
  $('trial').showModal()
})
$('trial-wish').addEventListener('input', () => { trialDirty = !!$('trial-wish').value })
$('cancel-trial').addEventListener('click', () => $('trial').close())
$('trial').addEventListener('cancel', event => { if (busy) event.preventDefault() })
$('trial-form').addEventListener('submit', async event => {
  event.preventDefault()
  if (busy) return
  const wish = $('trial-wish').value.trim()
  if (!wish) return note($('trial-note'), '请先写下愿望。', true)
  lock(true)
  $('trial-form').querySelector('fieldset').disabled = true
  try {
    const { items } = await request('preview', { wish })
    const entry = { ...items[0], manual: true }
    candidates.unshift(entry)
    trialDirty = false
    $('trial-form').reset()
    $('trial').close()
    lock(false)
    showCandidates(entry)
  } catch (error) { note($('trial-note'), error.message, true) }
  finally {
    lock(false)
    $('trial-form').querySelector('fieldset').disabled = false
  }
})

let draftIcon
const polishHistory = []
function showDraft({ gift, reply, icon, generatedIcon }) {
  $('gift').value = gift
  $('reply').value = reply
  draftIcon = typeof icon === 'object' ? icon : generatedIcon
  $('icon').replaceChildren()
  if (draftIcon) $('icon').add(new Option('生成图', ''))
  for (const [id, name] of Object.entries(state.icons)) $('icon').add(new Option(name, id))
  $('icon').value = typeof icon === 'object' ? '' : icon
  draw($('preview'), icon)
  $('undo-polish').hidden = !polishHistory.length
}
function updatePolish() {
  $('polish').disabled = !state.aiReady || !$('instruction').value.trim()
}
let editingTemplate = false
function openEditor(item, inLibrary = false) {
  editing = item
  editingTemplate = inLibrary
  $('edit-title').textContent = inLibrary ? (item.generic ? '编辑通用回信' : '编辑模板') : '编辑来信'
  $('save-edit').textContent = inLibrary ? '保存模板' : '暂存修改'
  editorDirty = false
  polishHistory.length = 0
  $('wish').value = item.wish
  $('keywords').value = item.keywords.join('，')
  $('instruction').value = ''
  $('instruction').disabled = !state.aiReady
  showDraft(item)
  updatePolish()
  const hint = inLibrary ? '点击「保存模板」后才会更新模板库，原匹配条件保留。' : '点击「暂存修改」更新候选卡片。'
  note($('edit-note'), (state.aiReady ? '润色后可继续修改。' : 'AI 未配置，可手动修改。') + hint)
  $('editor').showModal()
  $('editor').scrollTop = 0
}

const selectedIcon = () => $('icon').value || draftIcon
$('icon').addEventListener('change', () => draw($('preview'), selectedIcon()))
$('edit-form').addEventListener('input', () => { editorDirty = true })
function cancelEdit(event) {
  event.preventDefault()
  if ($('edit-fields').disabled) return
  if (!editorDirty || window.confirm('放弃这次编辑吗？')) {
    editorDirty = false
    $('editor').close()
  }
}
$('editor').addEventListener('cancel', cancelEdit)
$('cancel-edit').addEventListener('click', cancelEdit)
function readDraft() {
  const change = { icon: selectedIcon() }
  for (const [id, max] of [['wish', 60], ['gift', 14], ['reply', 66]]) {
    change[id] = $(id).value.trim().replace(/[\r\n]+/g, ' ')
    if (!change[id] || letters(change[id]) > max) {
      $(id).focus()
      return note($('edit-note'), `请填写 1 至 ${max} 字。`, true)
    }
  }
  change.keywords = $('keywords').value.split(/[,，、;；]/).map(s => s.trim()).filter(Boolean)
  if (change.keywords.length > 8 || change.keywords.some(word => letters(word) < 2 || letters(word) > 16)) {
    $('keywords').focus()
    return note($('edit-note'), '关键词最多 8 个，每个 2 至 16 字；也可以留空。', true)
  }
  return change
}
$('instruction').addEventListener('input', updatePolish)
$('polish').addEventListener('click', async () => {
  const instruction = $('instruction').value.trim()
  if (!instruction || !state.aiReady || $('edit-fields').disabled) return
  const draft = readDraft()
  if (!draft) return
  const before = { gift: $('gift').value, reply: $('reply').value, icon: draft.icon, generatedIcon: draftIcon, instruction: $('instruction').value }
  $('edit-fields').disabled = true
  $('polish').textContent = '润色中…'
  note($('edit-note'), '正在按你的要求修改这封信…')
  try {
    const result = await request('polish', { ...draft, instruction })
    polishHistory.push(before)
    showDraft({ ...result, generatedIcon: draftIcon })
    editorDirty = true
    $('instruction').value = ''
    updatePolish()
    note($('edit-note'), `已润色。可以继续提要求，满意后点击「${$('save-edit').textContent}」。`)
    $('gift').scrollIntoView({ block: 'nearest' })
  } catch (error) {
    note($('edit-note'), error.message + '，草稿已保留。', true)
  } finally {
    $('edit-fields').disabled = false
    $('polish').textContent = 'AI 润色'
  }
})
$('undo-polish').addEventListener('click', () => {
  const before = polishHistory.pop()
  if (!before) return
  showDraft(before)
  $('instruction').value = before.instruction
  updatePolish()
  note($('edit-note'), '已恢复到上次润色前，可以调整要求再试。')
})
$('edit-form').addEventListener('submit', async event => {
  event.preventDefault()
  if ($('edit-fields').disabled || busy) return
  const change = readDraft()
  if (!change) return
  if (editingTemplate) {
    $('edit-fields').disabled = true
    try { await changeTemplate('update', editing, change) }
    catch (error) { return note($('edit-note'), error.message + '，草稿已保留。', true) }
    finally { $('edit-fields').disabled = false }
  } else {
    Object.assign(editing, change, { edited: true, generatedIcon: draftIcon })
  }
  editorDirty = false
  $('editor').close()
  if (!editingTemplate) showCandidates(editing)
})

function readConfig() {
  return {
    aiEnabled: $('online').checked,
    templateFirst: $('template-first').checked,
    onlinePrompt: $('online-prompt').value.trim(),
    limitEnabled: $('limited').checked,
    dailyLimit: $('limit').valueAsNumber,
    threshold: $('threshold').valueAsNumber
  }
}

let aiBusy = false, aiDirty = false, configDirty = false
function markChanges() {
  $('unsaved').hidden = !aiDirty && !configDirty
}
function readAI() {
  return {
    provider: $('ai-provider').value, url: $('ai-url').value.trim(), model: $('ai-model').value.trim(),
    key: $('ai-key').value.trim(), temperature: $('ai-temperature').valueAsNumber, maxTokens: $('ai-tokens').valueAsNumber
  }
}
function updateAI() {
  const next = readAI()
  const reuse = state.aiReady && next.provider === state.ai.provider && next.url === state.ai.url
  $('ai-key').required = !reuse
  $('ai-key').placeholder = reuse ? '留空沿用已保存的密钥' : '请输入该接口的密钥'
  $('key-hint').textContent = state.aiReady && !reuse ? '地址或服务商已变更，请重新填写' : '仅保存在服务端，不回显'
  aiDirty = Object.keys(next).some(k => next[k] !== (k === 'key' ? '' : state.ai[k]))
  $('ai-undo').disabled = !aiDirty
  $('ai-save').disabled = !aiDirty && state.aiReady
  markChanges()
  note($('ai-note'), aiDirty ? 'AI 配置尚未保存。' : '')
}
function loadAI() {
  const cfg = state.ai
  $('ai-status').textContent = state.aiReady ? '已配置' : '未配置'
  $('ai-status').classList.toggle('missing', !state.aiReady)
  $('ai-mode').disabled = !state.aiReady
  $('online').disabled = !state.aiReady && !state.config.aiEnabled
  updateMode()
  if (!cfg) return note($('ai-note'), '请先重启本机 Node 服务，再刷新页面以使用 AI 配置。', true)
  $('ai-fields').disabled = false
  $('ai-provider').value = cfg.provider
  $('ai-model').value = cfg.model
  $('ai-url').value = cfg.url
  $('ai-key').value = ''
  $('ai-temperature').value = cfg.temperature
  $('ai-tokens').value = cfg.maxTokens
  updateAI()
}
$('ai-config').addEventListener('input', event => {
  if (event.target === $('ai-provider')) {
    const provider = event.target.value
    const preset = provider === state.ai.provider ? state.ai : state.ai.presets[provider]
    $('ai-url').value = preset.url
    $('ai-model').value = preset.model
    $('ai-key').value = ''
  }
  if (event.target === $('ai-url')) $('ai-key').value = ''
  updateAI()
})
$('ai-undo').addEventListener('click', loadAI)
$('ai-config').addEventListener('submit', async event => {
  event.preventDefault()
  if (aiBusy || !state.ai) return
  const save = event.submitter === $('ai-save')
  const next = readAI()
  aiBusy = true
  $('ai-fields').disabled = true
  note($('ai-note'), save ? '正在验证连接并保存…' : '正在测试连接…')
  try {
    const result = await request(save ? 'ai/save' : 'ai/test', next)
    if (save) {
      state.ai = result.ai
      state.aiReady = result.aiReady
      loadAI()
      note($('ai-note'), '已保存并生效。可前往选稿台使用 AI 模拟。')
    } else note($('ai-note'), aiDirty ? '连接成功。点击「保存 AI 配置」后生效。' : '连接成功，模型已返回有效 JSON。')
  } catch (error) { note($('ai-note'), error.message, true) }
  finally {
    $('ai-fields').disabled = false
    aiBusy = false
  }
})
function updateConfig() {
  const current = readConfig()
  $('template-first').disabled = !current.aiEnabled
  $('prompt-count').textContent = `${$('online-prompt').value.length} / 2000 字`
  $('online-prompt').setCustomValidity(current.onlinePrompt ? '' : '请填写提示词或恢复默认。')
  $('reset-prompt').disabled = current.onlinePrompt === state.defaultOnlinePrompt
  configDirty = Object.keys(current).some(k => current[k] !== state.config[k])
  markChanges()
  $('undo').disabled = !configDirty
  $('save').disabled = !configDirty
  note($('config-note'), configDirty ? '尚未保存，当前服务仍使用原设置。' : '')
}
function loadConfig() {
  const cfg = state.config
  $('online').checked = cfg.aiEnabled
  $('template-first').checked = cfg.templateFirst
  $('online').disabled = !state.aiReady && !cfg.aiEnabled
  $('limited').checked = cfg.limitEnabled
  $('limit').value = cfg.dailyLimit
  $('threshold').value = cfg.threshold
  $('online-prompt').value = cfg.onlinePrompt ?? ''
  updateConfig()
}
$('reset-prompt').addEventListener('click', () => {
  $('online-prompt').value = state.defaultOnlinePrompt
  updateConfig()
})
$('undo').addEventListener('click', loadConfig)
$('config').addEventListener('input', updateConfig)
$('config').addEventListener('submit', async event => {
  event.preventDefault()
  if (savingConfig) return
  const next = readConfig()
  savingConfig = true
  $('config-fields').disabled = true
  note($('config-note'), '正在保存…')
  try {
    await request('config', next)
    state.config = next
    loadConfig()
    note($('config-note'), '已保存，后续请求将使用新设置。')
  } catch (error) { note($('config-note'), error.message, true) }
  finally {
    $('config-fields').disabled = false
    savingConfig = false
  }
})

window.addEventListener('beforeunload', event => {
  if (busy || savingConfig || aiBusy || editorDirty || trialDirty || dirtyBatch() || !$('unsaved').hidden) {
    event.preventDefault()
    event.returnValue = true
  }
})

async function init() {
  $('retry').hidden = true
  note($('loading'), '正在连接北极邮局…')
  for (const button of nav) button.disabled = true
  try {
    if (!window.WishIcons) throw new Error('像素图标加载失败，请刷新页面。')
    state = await request('state')
    $('total').textContent = state.templates.length
    $('prompt').textContent = state.prompt
    $('batch').elements.mode.value = 'local'
    $('wx-status').textContent = state.wxReady ? '已配置' : '未配置'
    $('wx-status').classList.toggle('missing', !state.wxReady)
    loadAI()
    updateCount()
    loadConfig()
    for (const button of nav) button.disabled = false
    note($('loading'))
    navigate(nav[0])
    await generate()
  } catch (error) {
    note($('loading'), error.message, true)
    $('retry').hidden = false
  }
}

for (const button of nav) button.addEventListener('click', () => navigate(button))
$('retry').addEventListener('click', init)
paintVillage()
init()
