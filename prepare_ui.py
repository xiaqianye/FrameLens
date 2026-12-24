"""Build the native entry point alongside the standalone file:// demo."""
from pathlib import Path
u=Path(__file__).resolve().parent/'FrameLensUI'
html=(u/'index.html').read_text('utf8')
app=(u/'app.js').read_text('utf8')
def common(s):
    for before,after in [
        ('星野内容工作室','本地工作区'),('品牌素材库 · 12,480 项','离线素材库'),('林知夏','本机用户'),('内容资产管理员','本机离线'),('>星<','>本<'),('>林<','>本<'),
        ('30 天保留','本地隔离'),('到期后由系统自动清除','不会自动过期或删除'),('30 天内可随时恢复','可随时恢复'),('30 天内可恢复','可随时恢复'),
        ('恢复 30 天内清理的文件','恢复已隔离的文件'),('删除于','隔离于'),('${t.daysLeft} 天后自动清除','不会自动清除'),
        ('预计可释放','预计隔离量'),('预计释放','预计隔离'),('可释放','待隔离'),('累计释放空间','累计隔离量'),('释放空间','隔离大小'),
        ('每组重复仅保留 1 个版本，其余文件将移入回收站。','只移动已勾选文件，所有未勾选版本均保留。'),
        ('每组保留 1 个最佳版本','仅移动已勾选的文件'),('当前仅保留 1 个文件，无需清理','未勾选清理项，所有文件均保留'),
        ('最早入库','最早修改'),('保留最早加入素材库的版本','保留修改时间最早的版本'),('保留分辨率、码率或色彩空间最高的版本；同等画质时保留修改时间最早的版本。','完全一致时优先最早修改，近似副本按分辨率、时长和估算码率推荐。'),
        ('最新入库','最近修改'),('入库 ','修改 '),('构图、色彩与主体特征高度一致','依据画面明暗与色彩特征'),
        ('按当前选择实时计算','隔离占用空间，未永久删除'),('片段检索会同时比对画面与音频指纹，支持跨转码、裁切与混剪复用。','按每秒两帧比较画面及时间顺序，不分析音频。'),
        ('音频指纹一致','按画面比对'),('画面与音频指纹，可检索被截取、转码或混剪复用的镜头。','画面特征，可拖动选区两端调整范围。'),
        ('点击替换示例','支持 Ctrl + V 粘贴'),('换一个示例','选择文件'),('12,480 个素材','本地索引'),
        ('保留 <strong>1 个','保留 <strong>${g.items.length-cleanupIds.length} 个'),
        ("['编码', item.codec]","['封装', item.fmt]"),("['色彩', item.codec]","['修改', item.date]"),
        ('分辨率 / 格式 / 色彩','分辨率 / 格式 / 修改日期'),('${first.codec} · 文件大小一致','${first.date} · 文件大小一致'),
        ('${first.bitrate} · ${first.date}', '${first.bitrate} · ${first.fmt}'),
        ('<div class="metric-value">12.4','<div class="metric-value">0'),('18 个文件</span> · 全部可回溯','0 个文件</span> · 全部可回溯'),
        ('id="nav-review-count">10','id="nav-review-count">0'),('id="nav-trash-count">3','id="nav-trash-count">0'),
        ('最近扫描：12 分钟前','正在读取本地索引'),('12 分钟前','尚未扫描')]:
        s=s.replace(before,after)
    return s
html=common(html).replace('  <script src="scenes.js"></script>','  <script src="qrc:///qtwebchannel/qwebchannel.js"></script>')
html=html.replace('  <script src="app.js"></script>','  <script src="native-app.js"></script>\n  <script src="desktop.js"></script>').replace('</head>','<link rel="stylesheet" href="desktop.css"></head>')
html=html.replace('<body>','<body class="starting">').replace('<script src="native-app.js">','<script src="scenes.js"></script><script src="native-app.js">')
html=html.replace('<script src="desktop.js">','<script src="choices.js"></script><script src="discovery.js"></script><script src="library.js"></script><script src="playback.js"></script><script src="curation.js"></script><script src="scan.js"></script><script src="workspaces.js"></script><script src="desktop.js">')
(u/'desktop.html').write_text(html,encoding='utf8')
app=common(app)
def splice(start,end,replacement):
    global app
    i=app.index(start)
    j=app.index(end,i)
    app=app[:i]+replacement+app[j:]
splice('const groups = [','const state = {','const groups=[],assets={},queries={image:[],clip:[]},initialQueue=[],initialTrash=[];\n')
splice('  if (hasHit) {\n    body +=','  const primaryLabel =',"""  body += '<div class="reason-chips"><span class="reason-chip">画面特征匹配</span>' + (hasHit ? '<span class="hit-pill">命中 '+top.hit+'</span>' : '')+'</div>';
""")
app=app.replace("document.addEventListener('DOMContentLoaded', init);",'')
splice('  const assetList = Object.values(assets)','  let html =','  const assetList = paletteAssets;\n')
app=app.replace('const shown = items.slice(0, 5);','const shown = items;')
app=app.replace("showToast('规则已保存，将在下次扫描时生效');","saveRules();")
app=app.replace("showToast('已导出处理记录（演示数据）')","exportLog()")
app=app.replace("() => importInput.click()","() => foldersDialog()")
app=app.replace("() => showToast('当前工作区：本地工作区 · 品牌素材库')","() => workspacesDialog()")
app=app.replace("() => showToast('本机用户 · 本机离线 · 在线')","() => bridge.reveal('')")
app=app.replace("() => showToast('暂无新通知，素材库同步正常')","() => navigate('queue')")
app=app.replace("renderReviewMetrics();\n  renderDetail(false);","renderReviewMetrics();\n  renderBatchBar();\n  renderDetail(false);")
app=app.replace("list.innerHTML = visible.map(groupItemHTML).join('');","list.innerHTML = visible.slice(0,pageLimit).map(groupItemHTML).join('') + (visible.length>pageLimit?'<button class=\"btn btn-outline\" onclick=\"moreGroups()\">加载更多分组</button>':'');")
# In the native app exact and visual groups may share an asset.
app=app.replace('const files = pending.reduce((n, g) => n + g.items.length, 0);','const stats=uniqueStats(pending), files=stats.files;')
app=app.replace('pending.reduce((n, g) => n + getCleanupIds(g).length, 0)','stats.count').replace('pending.reduce((n, g) => n + groupFreed(g), 0)','stats.size')
app=app.replace('pending.reduce((sum, g) => sum + groupFreed(g), 0)','uniqueStats(pending).size')
app=app.replace('const files = selected.reduce((n, g) => n + getCleanupIds(g).length, 0);','const stats=uniqueStats(selected), files=stats.count;').replace('selected.reduce((n, g) => n + groupFreed(g), 0)','stats.size')
app=app.replace("if (prev) set.add(prev);","if (prev && g.match==='exact' && !g.items.find(i=>i.id===prev)?.protected) set.add(prev);")
app=app.replace("item.id !== keepId && set.has(item.id)","!item.protected && item.id !== keepId && set.has(item.id)")
app=app.replace("${kept ? 'disabled' : ''} aria-label","${kept||item.protected ? 'disabled' : ''} aria-label").replace('>${esc(item.name)}</h3>',">${item.protected?'🔒 ':''}${esc(item.name)}</h3>")
app=app.replace("const status = t.status === 'running'","const status = t.status === 'pending' ? '<strong>待核对</strong>' : t.status === 'running'")
app=app.replace("function getGroup(id) { return groups.find((g) => g.id === id) || null; }","function getGroup(id) { return groupById.get(id) || null; }")
app=app.replace("state.review.ignored = snapshot.ignored;", "state.review.ignored = snapshot.ignored;recordReview(g);")
app=app.replace("else if (view === 'queue') renderQueue();","else if (view === 'library') loadVideos(); else if (view === 'playback') loadPlayback(); else if (view === 'discover') renderPicks(); else if (view === 'queue') renderQueue();")
app=app.replace("    { view: 'queue', title:", "    { view: 'library', title: '视频库', sub: '全部视频、收藏和标签', icon: 'film', meta: '视频', keywords: '视频库 收藏 标签 改名' },\n    { view: 'playback', title: '播放记录', sub: '最近播放、搜索和再次播放', icon: 'clock', meta: '视频', keywords: '播放记录 历史 history' },\n    { view: 'discover', title: '随机看', sub: '随机挑选本地视频', icon: 'shuffle', meta: '视频', keywords: '随机 观看 播放 封面 random' },\n    { view: 'queue', title:")
(u/'native-app.js').write_text(app,encoding='utf8')
