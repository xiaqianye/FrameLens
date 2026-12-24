const MB = 1 / 1024;

const ic = (name, extra = '') => `<svg class="ic ${extra}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const esc = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

function formatSize(gb) {
  if (!Number.isFinite(gb) || gb <= 0) return '0 MB';
  if (gb >= 1) return gb.toFixed(2) + ' GB';
  const mb = gb * 1024;
  if (mb >= 100) return Math.round(mb) + ' MB';
  return (Math.round(mb * 10) / 10).toFixed(1).replace(/\.0$/, '') + ' MB';
}

function formatMetric(gb) {
  if (gb >= 1) return { value: gb.toFixed(1), unit: 'GB' };
  return { value: String(Math.round(gb * 1024)), unit: 'MB' };
}

function parseClock(text) {
  const parts = String(text).split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return (parts[0] || 0) * 60 + (parts[1] || 0);
}

function fmtClock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

function segPct(hit, duration) {
  if (!hit || !duration) return { left: 0, width: 0 };
  const [a, b] = hit.split(/[–-]/);
  const total = parseClock(duration);
  const start = parseClock(a);
  const end = parseClock(b);
  if (!total) return { left: 0, width: 0 };
  return { left: clamp((start / total) * 100, 0, 100), width: clamp(((end - start) / total) * 100, 1.5, 100) };
}

function setRangeFill(input) {
  if (!input) return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value);
  const pct = max === min ? 0 : ((val - min) / (max - min)) * 100;
  input.style.setProperty('--pct', pct + '%');
}

function scoreDims(score) {
  return {
    构图: clamp(Math.round(score + 1), 60, 99),
    色彩: clamp(Math.round(score + 2), 60, 99),
    主体: clamp(Math.max(60, score - 1), 60, 99),
    音频: clamp(Math.round(score + 1), 60, 99)
  };
}

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

const groups = [
  {
    id: 'g1', title: '海边日落_航拍_4K.mp4', kind: 'video', match: 'exact', scene: 'sunset',
    desc: '3 个文件字节级一致 · 文件名与路径不同', hash: '9f2c41d8…a71e',
    keepShort: '4K 主版本', keepReason: '保留修改时间最早、位于成片目录的 4K 主版本',
    items: [
      { id: 'g1a', name: '海边日落_航拍_4K.mp4', path: '/品牌素材/2026/秋日企划/成片/', size: 4.82, dims: '3840×2160', duration: '00:42', fmt: 'MP4', codec: 'H.265', bitrate: '48.2 Mbps', date: '2026-11-02 14:20', scene: 'sunset', rec: true },
      { id: 'g1b', name: '海边日落_航拍_4K_副本.mp4', path: '/下载/微信文件/2026-11/', size: 4.82, dims: '3840×2160', duration: '00:42', fmt: 'MP4', codec: 'H.265', bitrate: '48.2 Mbps', date: '2026-11-18 09:12', scene: 'sunset' },
      { id: 'g1c', name: '海边日落_航拍_4K(1).mp4', path: '/剪辑工程/秋日企划/素材/备份/', size: 4.82, dims: '3840×2160', duration: '00:42', fmt: 'MP4', codec: 'H.265', bitrate: '48.2 Mbps', date: '2026-11-09 21:47', scene: 'sunset' }
    ]
  },
  {
    id: 'g2', title: '品牌主视觉_横版.jpg', kind: 'image', match: 'similar', scene: 'wave',
    desc: '同一底片的 4 个导出版本 · 分辨率与压缩质量不同', similarity: 98,
    diffValue: '分辨率 / 压缩质量', diffNote: '构图与色彩一致，分辨率覆盖 1920×1080 至 3840×2160',
    keepShort: '4K 未压缩原图', keepReason: '保留 3840×2160、未压缩的 24.6 MB 主版本',
    items: [
      { id: 'g2a', name: '品牌主视觉_横版.jpg', path: '/品牌素材/2026/品牌升级/主视觉/', size: 24.6 * MB, dims: '3840×2160', fmt: 'JPG', codec: 'sRGB', date: '2026-11-03 10:05', scene: 'wave', rec: true },
      { id: 'g2b', name: '品牌主视觉_横版_压缩.jpg', path: '/官网/2026/品牌升级/上传/', size: 12.8 * MB, dims: '1920×1080', fmt: 'JPG', codec: 'sRGB', date: '2026-11-04 11:32', scene: 'wave' },
      { id: 'g2c', name: '品牌主视觉_横版_社媒版.jpg', path: '/社媒/小红书/品牌升级/', size: 18.2 * MB, dims: '2160×2160', fmt: 'JPG', codec: 'sRGB', date: '2026-11-05 09:18', scene: 'wave' },
      { id: 'g2d', name: '品牌主视觉_横版_旧稿.jpg', path: '/下载/邮件附件/品牌升级/', size: 9.6 * MB, dims: '2560×1440', fmt: 'PNG', codec: 'sRGB', date: '2026-10-29 16:40', scene: 'wave' }
    ]
  },
  {
    id: 'g3', title: '新品礼盒_开箱_竖版.mp4', kind: 'video', match: 'clip', scene: 'product',
    desc: '高光切片与完整原片局部重合 · 重合 18 秒', clipRange: '00:18–00:36',
    clipNote: '高光切片与完整原片 00:18–00:36 完全重合，时长 18 秒', keepShort: '保留完整原片',
    keepReason: '完整原片 01:32 保留；重导出与 18 秒切片为二次加工版本',
    items: [
      { id: 'g3a', name: '新品礼盒_开箱_竖版.mp4', path: '/品牌素材/2026/冬季新品/成片/', size: 6.40, dims: '2160×3840', duration: '01:32', fmt: 'MP4', codec: 'H.265', bitrate: '52.4 Mbps', date: '2026-11-15 18:10', scene: 'product', rec: true },
      { id: 'g3b', name: '新品礼盒_开箱_竖版_重导出.mp4', path: '/剪辑工程/冬季新品/导出/', size: 4.86, dims: '2160×3840', duration: '01:32', fmt: 'MP4', codec: 'H.264', bitrate: '38.1 Mbps', date: '2026-11-16 10:22', scene: 'product' },
      { id: 'g3c', name: '新品礼盒_开箱_高光切片.mp4', path: '/社媒/抖音/冬季新品/', size: 1.12, dims: '1080×1920', duration: '00:18', fmt: 'MP4', codec: 'H.264', bitrate: '12.6 Mbps', date: '2026-11-17 14:05', scene: 'product' }
    ]
  },
  {
    id: 'g4', title: '雾中森林_空镜.mov', kind: 'video', match: 'exact', scene: 'forest',
    desc: '2 个文件字节级一致 · 分别位于素材库与工程目录', hash: 'c81a07e4…3b92',
    keepShort: 'ProRes 母版', keepReason: '保留素材库中的 ProRes 422 母版，工程备份可重新生成',
    items: [
      { id: 'g4a', name: '雾中森林_空镜.mov', path: '/品牌素材/2026/秋日企划/空镜/', size: 3.24, dims: '3840×2160', duration: '00:54', fmt: 'MOV', codec: 'ProRes 422', bitrate: '86.0 Mbps', date: '2026-11-06 08:44', scene: 'forest', rec: true },
      { id: 'g4b', name: '雾中森林_空镜_备份.mov', path: '/剪辑工程/秋日企划/素材/', size: 3.24, dims: '3840×2160', duration: '00:54', fmt: 'MOV', codec: 'ProRes 422', bitrate: '86.0 Mbps', date: '2026-11-07 19:03', scene: 'forest' }
    ]
  },
  {
    id: 'g5', title: '城市夜景_延时摄影.mp4', kind: 'video', match: 'similar', scene: 'city',
    desc: '同一镜头的 3 个转码版本 · 码率与平台水印不同', similarity: 94,
    diffValue: '分辨率 / 码率', diffNote: '画面内容一致，码率覆盖 14.2–46.8 Mbps，社媒版带平台水印',
    keepShort: '4K 高码率版本', keepReason: '保留 3840×2160、46.8 Mbps 的无水印主版本',
    items: [
      { id: 'g5a', name: '城市夜景_延时摄影.mp4', path: '/品牌素材/2026/城市系列/成片/', size: 2.16, dims: '3840×2160', duration: '00:36', fmt: 'MP4', codec: 'H.265', bitrate: '46.8 Mbps', date: '2026-11-12 20:15', scene: 'city', rec: true },
      { id: 'g5b', name: '城市夜景_延时摄影_1080p.mp4', path: '/官网/2026/城市系列/', size: 1.32, dims: '1920×1080', duration: '00:36', fmt: 'MP4', codec: 'H.264', bitrate: '22.4 Mbps', date: '2026-11-12 21:02', scene: 'city' },
      { id: 'g5c', name: '城市夜景_延时摄影_社媒.mp4', path: '/社媒/视频号/城市系列/', size: 0.84, dims: '1920×1080', duration: '00:36', fmt: 'MP4', codec: 'H.264', bitrate: '14.2 Mbps', date: '2026-11-13 09:40', scene: 'city' }
    ]
  },
  {
    id: 'g6', title: '咖啡新品_静物图.png', kind: 'image', match: 'similar', scene: 'coffee',
    desc: '5 个尺寸与色彩空间不同的版本 · 主体完全一致', similarity: 97,
    diffValue: '色彩空间 / 分辨率', diffNote: '构图与主体一致，色彩空间覆盖 sRGB 与 AdobeRGB',
    keepShort: 'AdobeRGB 精修原图', keepReason: '保留 3200×2400、AdobeRGB 的精修原图',
    items: [
      { id: 'g6a', name: '咖啡新品_静物图.png', path: '/品牌素材/2026/咖啡新品/精修/', size: 8.4 * MB, dims: '3200×2400', fmt: 'PNG', codec: 'AdobeRGB', date: '2026-11-08 13:20', scene: 'coffee', rec: true },
      { id: 'g6b', name: '咖啡新品_静物图_社媒.jpg', path: '/社媒/小红书/咖啡新品/', size: 5.8 * MB, dims: '2400×1800', fmt: 'JPG', codec: 'sRGB', date: '2026-11-09 10:08', scene: 'coffee' },
      { id: 'g6c', name: '咖啡新品_静物图_电商.jpg', path: '/电商/天猫/详情页/', size: 4.4 * MB, dims: '1600×1200', fmt: 'JPG', codec: 'sRGB', date: '2026-11-09 11:42', scene: 'coffee' },
      { id: 'g6d', name: '咖啡新品_静物图_旧版.png', path: '/下载/供应商/返图/', size: 6.2 * MB, dims: '3200×2400', fmt: 'PNG', codec: 'sRGB', date: '2026-11-06 17:35', scene: 'coffee' },
      { id: 'g6e', name: '咖啡新品_静物图_缩略图.jpg', path: '/官网/咖啡新品/', size: 3.2 * MB, dims: '800×600', fmt: 'JPG', codec: 'sRGB', date: '2026-11-10 09:12', scene: 'coffee' }
    ]
  },
  {
    id: 'g7', title: '秋日公路_花絮.mp4', kind: 'video', match: 'exact', scene: 'autumn',
    desc: '2 个文件字节级一致 · 网盘副本可清理', hash: '7d3e9b12…f04c',
    keepShort: '素材库主版本', keepReason: '保留素材库主版本；网盘副本与主版本字节级一致',
    items: [
      { id: 'g7a', name: '秋日公路_花絮.mp4', path: '/品牌素材/2026/秋日企划/花絮/', size: 1.48, dims: '3840×2160', duration: '00:28', fmt: 'MP4', codec: 'H.265', bitrate: '41.2 Mbps', date: '2026-11-10 16:30', scene: 'autumn', rec: true },
      { id: 'g7b', name: '秋日公路_花絮_副本.mp4', path: '/下载/网盘/秋日企划/', size: 1.48, dims: '3840×2160', duration: '00:28', fmt: 'MP4', codec: 'H.265', bitrate: '41.2 Mbps', date: '2026-11-11 08:05', scene: 'autumn' }
    ]
  },
  {
    id: 'g8', title: '沙丘_品牌大片_封面.jpg', kind: 'image', match: 'similar', scene: 'dunes',
    desc: '同一底片的 4 个裁切版本 · 横竖版构图不同', similarity: 91,
    diffValue: '裁切构图 / 分辨率', diffNote: '同一底片裁切与压缩，横竖版构图存在差异',
    keepShort: '最高分辨率原图', keepReason: '保留 3200×1800 的最高分辨率原图',
    items: [
      { id: 'g8a', name: '沙丘_品牌大片_封面.jpg', path: '/品牌素材/2026/沙丘企划/封面/', size: 9.6 * MB, dims: '3200×1800', fmt: 'JPG', codec: 'sRGB', date: '2026-10-28 15:10', scene: 'dunes', rec: true },
      { id: 'g8b', name: '沙丘_品牌大片_封面_横版.jpg', path: '/社媒/微博/沙丘企划/', size: 7.8 * MB, dims: '2560×1440', fmt: 'JPG', codec: 'sRGB', date: '2026-10-29 10:22', scene: 'dunes' },
      { id: 'g8c', name: '沙丘_品牌大片_封面_竖版.jpg', path: '/社媒/小红书/沙丘企划/', size: 5.4 * MB, dims: '1440×2560', fmt: 'JPG', codec: 'sRGB', date: '2026-10-29 10:26', scene: 'dunes' },
      { id: 'g8d', name: '沙丘_品牌大片_封面_预览.jpg', path: '/下载/客户确认/', size: 3.6 * MB, dims: '1600×900', fmt: 'JPG', codec: 'sRGB', date: '2026-10-27 18:48', scene: 'dunes' }
    ]
  },
  {
    id: 'g9', title: '雪地木屋_圣诞企划.png', kind: 'image', match: 'exact', scene: 'snow',
    desc: '3 个文件字节级一致 · 邮件附件与归档副本', hash: 'a4b80f36…92de',
    keepShort: '素材库主版本', keepReason: '保留素材库主版本；副本与备份字节级一致',
    items: [
      { id: 'g9a', name: '雪地木屋_圣诞企划.png', path: '/品牌素材/2026/圣诞企划/主图/', size: 6.2 * MB, dims: '3000×2000', fmt: 'PNG', codec: 'sRGB', date: '2026-11-01 11:15', scene: 'snow', rec: true },
      { id: 'g9b', name: '雪地木屋_圣诞企划_副本.png', path: '/下载/邮件附件/圣诞企划/', size: 6.2 * MB, dims: '3000×2000', fmt: 'PNG', codec: 'sRGB', date: '2026-11-02 09:30', scene: 'snow' },
      { id: 'g9c', name: '雪地木屋_圣诞企划_备份.png', path: '/设计/归档/2026/圣诞企划/', size: 6.2 * MB, dims: '3000×2000', fmt: 'PNG', codec: 'sRGB', date: '2026-11-02 20:44', scene: 'snow' }
    ]
  },
  {
    id: 'g10', title: '新品香水_电商主图.jpg', kind: 'image', match: 'similar', scene: 'floral',
    desc: '3 个精修与压缩版本 · 主体构图一致', similarity: 95,
    diffValue: '精修程度 / 色彩空间', diffNote: '主体与构图一致，精修程度与色彩空间不同',
    keepShort: 'AdobeRGB 精修版本', keepReason: '保留 2400×3000、AdobeRGB 的精修主图',
    items: [
      { id: 'g10a', name: '新品香水_电商主图.jpg', path: '/品牌素材/2026/香水新品/电商/', size: 7.2 * MB, dims: '2400×3000', fmt: 'JPG', codec: 'AdobeRGB', date: '2026-11-14 14:02', scene: 'floral', rec: true },
      { id: 'g10b', name: '新品香水_电商主图_压缩.jpg', path: '/电商/京东/主图/', size: 4.1 * MB, dims: '1440×1800', fmt: 'JPG', codec: 'sRGB', date: '2026-11-15 09:12', scene: 'floral' },
      { id: 'g10c', name: '新品香水_电商主图_旧版.jpg', path: '/下载/供应商/返图/', size: 5.8 * MB, dims: '2000×2500', fmt: 'JPG', codec: 'sRGB', date: '2026-11-12 16:25', scene: 'floral' }
    ]
  }
];

const assets = {
  a1: { id: 'a1', title: '海边日落_航拍_4K.mp4', type: 'video', scene: 'sunset', duration: '00:42', dims: '3840×2160', size: 4.82, fmt: 'MP4', date: '2026-11-02', groupId: 'g1', folder: '/品牌素材/2026/秋日企划/成片/' },
  a2: { id: 'a2', title: '海边日落_航拍_4K_副本.mp4', type: 'video', scene: 'sunset', duration: '00:42', dims: '3840×2160', size: 4.82, fmt: 'MP4', date: '2026-11-18', groupId: 'g1', folder: '/下载/微信文件/2026-11/' },
  a3: { id: 'a3', title: '海岸线_航拍空镜.mp4', type: 'video', scene: 'wave', duration: '01:18', dims: '3840×2160', size: 3.60, fmt: 'MOV', date: '2026-10-21', groupId: null, folder: '/品牌素材/2026/海岸线企划/空镜/' },
  a4: { id: 'a4', title: '秋日企划_混剪成片.mp4', type: 'video', scene: 'autumn', duration: '02:06', dims: '1920×1080', size: 1.86, fmt: 'MP4', date: '2026-11-09', groupId: null, folder: '/品牌素材/2026/秋日企划/混剪/' },
  a5: { id: 'a5', title: '城市夜景_延时摄影.mp4', type: 'video', scene: 'city', duration: '00:36', dims: '3840×2160', size: 2.16, fmt: 'MP4', date: '2026-11-12', groupId: 'g5', folder: '/品牌素材/2026/城市系列/成片/' },
  a6: { id: 'a6', title: '雾中森林_空镜.mov', type: 'video', scene: 'forest', duration: '00:54', dims: '3840×2160', size: 3.24, fmt: 'MOV', date: '2026-11-06', groupId: 'g4', folder: '/品牌素材/2026/秋日企划/空镜/' },
  a7: { id: 'a7', title: '新品礼盒_开箱_竖版.mp4', type: 'video', scene: 'product', duration: '01:32', dims: '2160×3840', size: 6.40, fmt: 'MP4', date: '2026-11-15', groupId: 'g3', folder: '/品牌素材/2026/冬季新品/成片/' },
  a8: { id: 'a8', title: '咖啡新品_种草视频.mp4', type: 'video', scene: 'coffee', duration: '00:48', dims: '1080×1920', size: 2.80, fmt: 'MP4', date: '2026-11-08', groupId: null, folder: '/品牌素材/2026/咖啡新品/视频/' },
  a9: { id: 'a9', title: '品牌主视觉_横版.jpg', type: 'image', scene: 'wave', dims: '3840×2160', size: 24.6 * MB, fmt: 'JPG', date: '2026-11-03', groupId: 'g2', folder: '/品牌素材/2026/品牌升级/主视觉/' },
  a10: { id: 'a10', title: '品牌主视觉_方版.jpg', type: 'image', scene: 'wave', dims: '2160×2160', size: 18.2 * MB, fmt: 'JPG', date: '2026-11-03', groupId: 'g2', folder: '/社媒/小红书/品牌升级/' },
  a11: { id: 'a11', title: '海边日落_封面.jpg', type: 'image', scene: 'sunset', dims: '2560×1440', size: 9.8 * MB, fmt: 'JPG', date: '2026-11-05', groupId: null, folder: '/品牌素材/2026/秋日企划/封面/' },
  a12: { id: 'a12', title: '沙丘_品牌大片_封面.jpg', type: 'image', scene: 'dunes', dims: '3200×1800', size: 9.6 * MB, fmt: 'JPG', date: '2026-10-28', groupId: 'g8', folder: '/品牌素材/2026/沙丘企划/封面/' },
  a13: { id: 'a13', title: '雪山湖泊_空镜.jpg', type: 'image', scene: 'lake', dims: '4096×2304', size: 14.2 * MB, fmt: 'JPG', date: '2026-10-17', groupId: null, folder: '/品牌素材/2026/旅行系列/空镜/' },
  a14: { id: 'a14', title: '咖啡新品_静物图.png', type: 'image', scene: 'coffee', dims: '3200×2400', size: 8.4 * MB, fmt: 'PNG', date: '2026-11-08', groupId: 'g6', folder: '/品牌素材/2026/咖啡新品/精修/' },
  a15: { id: 'a15', title: '秋日公路_花絮.mp4', type: 'video', scene: 'autumn', duration: '00:28', dims: '3840×2160', size: 1.48, fmt: 'MP4', date: '2026-11-10', groupId: 'g7', folder: '/品牌素材/2026/秋日企划/花絮/' },
  a16: { id: 'a16', title: '雪地木屋_圣诞企划.png', type: 'image', scene: 'snow', dims: '3000×2000', size: 6.2 * MB, fmt: 'PNG', date: '2026-11-01', groupId: 'g9', folder: '/品牌素材/2026/圣诞企划/主图/' },
  a17: { id: 'a17', title: '新品香水_电商主图.jpg', type: 'image', scene: 'floral', dims: '2400×3000', size: 7.2 * MB, fmt: 'JPG', date: '2026-11-14', groupId: 'g10', folder: '/品牌素材/2026/香水新品/电商/' },
  a18: { id: 'a18', title: '城市夜景_竖版封面.jpg', type: 'image', scene: 'city', dims: '2160×3840', size: 5.6 * MB, fmt: 'JPG', date: '2026-11-12', groupId: null, folder: '/社媒/视频号/城市系列/' }
};

const queries = {
  image: [
    {
      id: 'qi1', mode: 'image', title: '品牌主视觉_参考图.jpg', file: '品牌主视觉_参考图.jpg', scene: 'wave',
      dims: '1920×1080', size: 1.2 * MB, fmt: 'JPG', meta: '1920×1080 · 1.2 MB · JPG',
      desc: '航拍海岸线 · 青绿海水与沙洲', short: '品牌主视觉_参考图', time: '10:24',
      matches: [
        { asset: 'a9', score: 98 }, { asset: 'a10', score: 96 }, { asset: 'a3', score: 94 }, { asset: 'a12', score: 86 },
        { asset: 'a1', score: 84 }, { asset: 'a13', score: 81 }, { asset: 'a11', score: 78 }, { asset: 'a8', score: 74 }
      ]
    },
    {
      id: 'qi2', mode: 'image', title: '海边日落_参考帧.jpg', file: '海边日落_参考帧.jpg', scene: 'sunset',
      dims: '1920×1080', size: 1.8 * MB, fmt: 'JPG', meta: '1920×1080 · 1.8 MB · JPG',
      desc: '日落海面 · 暖色逆光参考', short: '海边日落_参考帧', time: '09:48',
      matches: [
        { asset: 'a1', score: 95 }, { asset: 'a11', score: 93 }, { asset: 'a2', score: 92 }, { asset: 'a3', score: 87 },
        { asset: 'a12', score: 83 }, { asset: 'a4', score: 80 }, { asset: 'a15', score: 77 }, { asset: 'a10', score: 72 }
      ]
    },
    {
      id: 'qi3', mode: 'image', title: '咖啡杯_灵感图.jpg', file: '咖啡杯_灵感图.jpg', scene: 'coffee',
      dims: '1600×1200', size: 0.9 * MB, fmt: 'JPG', meta: '1600×1200 · 0.9 MB · JPG',
      desc: '俯拍咖啡静物 · 暖棕色调', short: '咖啡杯_灵感图', time: '昨天',
      matches: [
        { asset: 'a14', score: 97 }, { asset: 'a8', score: 93 }, { asset: 'a6', score: 82 }, { asset: 'a16', score: 79 },
        { asset: 'a12', score: 77 }, { asset: 'a17', score: 75 }, { asset: 'a7', score: 72 }, { asset: 'a13', score: 69 }
      ]
    }
  ],
  clip: [
    {
      id: 'qc1', mode: 'clip', title: '海边日落_直播切片.mp4', file: '海边日落_直播切片.mp4', scene: 'sunset',
      dims: '1080×1920', size: 86.4 * MB, fmt: 'MP4', duration: '00:42', meta: '00:42 · 1080×1920 · 86.4 MB',
      desc: '直播切片 · 含 15 秒海边日落画面', short: '海边日落_直播切片', time: '10:31',
      segment: { start: 12, end: 27, total: 42 },
      matches: [
        { asset: 'a1', score: 96, hit: '00:12–00:27' }, { asset: 'a2', score: 94, hit: '00:12–00:27' }, { asset: 'a3', score: 89, hit: '00:06–00:21' }, { asset: 'a4', score: 86, hit: '00:48–01:03' },
        { asset: 'a11', score: 82 }, { asset: 'a15', score: 79, hit: '00:04–00:19' }, { asset: 'a12', score: 76 }, { asset: 'a13', score: 72 }
      ]
    },
    {
      id: 'qc2', mode: 'clip', title: '咖啡新品_口播切片.mp4', file: '咖啡新品_口播切片.mp4', scene: 'coffee',
      dims: '1080×1920', size: 64.2 * MB, fmt: 'MP4', duration: '00:36', meta: '00:36 · 1080×1920 · 64.2 MB',
      desc: '口播切片 · 00:05–00:18 产品特写', short: '咖啡新品_口播切片', time: '昨天',
      segment: { start: 5, end: 18, total: 36 },
      matches: [
        { asset: 'a8', score: 95, hit: '00:05–00:18' }, { asset: 'a14', score: 91 }, { asset: 'a7', score: 86, hit: '00:22–00:35' }, { asset: 'a6', score: 81, hit: '00:10–00:23' },
        { asset: 'a16', score: 78 }, { asset: 'a17', score: 75 }, { asset: 'a12', score: 73 }, { asset: 'a13', score: 70 }
      ]
    },
    {
      id: 'qc3', mode: 'clip', title: '城市夜景_预告片.mp4', file: '城市夜景_预告片.mp4', scene: 'city',
      dims: '1920×1080', size: 128.6 * MB, fmt: 'MP4', duration: '00:48', meta: '00:48 · 1920×1080 · 128.6 MB',
      desc: '预告片片段 · 00:30–00:44 夜景延时', short: '城市夜景_预告片', time: '12-18',
      segment: { start: 30, end: 44, total: 48 },
      matches: [
        { asset: 'a5', score: 94, hit: '00:30–00:44' }, { asset: 'a18', score: 90 }, { asset: 'a1', score: 85, hit: '00:18–00:32' }, { asset: 'a4', score: 82, hit: '01:10–01:24' },
        { asset: 'a3', score: 79, hit: '00:40–00:54' }, { asset: 'a12', score: 76 }, { asset: 'a13', score: 74 }, { asset: 'a16', score: 71 }
      ]
    }
  ]
};

const initialQueue = [
  {
    id: 'T-1042', title: '海边日落_航拍_4K.mp4 等 4 个文件', note: '2 组重复 · 人工确认清理', files: 4, freed: 7.30,
    operator: '林知夏', time: '今天 10:12', status: 'done',
    items: [
      { name: '海边日落_航拍_4K_副本.mp4', scene: 'sunset', type: 'video', size: 4.82, path: '/下载/微信文件/2026-11/' },
      { name: '海边日落_航拍_1080p.mp4', scene: 'sunset', type: 'video', size: 1.24, path: '/剪辑工程/秋日企划/导出/' },
      { name: '城市夜景_延时摄影_低码率.mp4', scene: 'city', type: 'video', size: 0.84, path: '/社媒/视频号/城市系列/' },
      { name: '秋日公路_花絮_副本.mp4', scene: 'autumn', type: 'video', size: 0.40, path: '/下载/网盘/秋日企划/' }
    ]
  },
  {
    id: 'T-1041', title: '雾中森林_空镜_备份.mov 等 2 个文件', note: '1 组重复 · 人工确认清理', files: 2, freed: 2.96,
    operator: '周予安', time: '昨天 17:40', status: 'done',
    items: [
      { name: '雾中森林_空镜_1080p.mov', scene: 'forest', type: 'video', size: 1.86, path: '/剪辑工程/秋日企划/导出/' },
      { name: '雾中森林_空镜_压缩版.mp4', scene: 'forest', type: 'video', size: 1.10, path: '/官网/2026/秋日企划/' }
    ]
  },
  {
    id: 'T-1040', title: '品牌主视觉_横版_压缩.jpg 等 6 个文件', note: '3 组重复 · 图片专项', files: 6, freed: 86 * MB,
    operator: '林知夏', time: '昨天 15:08', status: 'done',
    items: [
      { name: '品牌主视觉_横版_压缩.jpg', scene: 'wave', type: 'image', size: 12.8 * MB, path: '/官网/2026/品牌升级/上传/' },
      { name: '品牌主视觉_横版_旧稿.jpg', scene: 'wave', type: 'image', size: 9.6 * MB, path: '/下载/邮件附件/品牌升级/' },
      { name: '品牌主视觉_方版_旧版.jpg', scene: 'wave', type: 'image', size: 14.2 * MB, path: '/下载/微信文件/2026-10/' },
      { name: '沙丘_封面_压缩.jpg', scene: 'dunes', type: 'image', size: 15.6 * MB, path: '/官网/2026/沙丘企划/' },
      { name: '雪地木屋_副本.png', scene: 'snow', type: 'image', size: 12.4 * MB, path: '/下载/邮件附件/圣诞企划/' },
      { name: '新品香水_主图_旧版.jpg', scene: 'floral', type: 'image', size: 21.4 * MB, path: '/下载/供应商/返图/' }
    ]
  },
  {
    id: 'T-1039', title: '秋日企划_备份目录', note: '规则清理 · 低码率版本', files: 8, freed: 3.12,
    operator: '系统自动', time: '12-18 23:00', status: 'done',
    items: [
      { name: '秋日企划_混剪_低码率.mp4', scene: 'autumn', type: 'video', size: 1.24, path: '/备份/2026/秋日企划/' },
      { name: '秋日企划_花絮_备份.mp4', scene: 'autumn', type: 'video', size: 0.96, path: '/备份/2026/秋日企划/' },
      { name: '沙丘_封面_预览.jpg', scene: 'dunes', type: 'image', size: 0.52, path: '/下载/客户确认/' },
      { name: '城市夜景_预览.mp4', scene: 'city', type: 'video', size: 0.40, path: '/下载/客户确认/' }
    ]
  }
];

const initialTrash = [
  { id: 'tr1', name: '海边日落_航拍_4K_旧版.mp4', type: 'video', scene: 'sunset', size: 4.12, dims: '3840×2160', deletedAt: '今天 09:32', daysLeft: 29, from: '重复审核' },
  { id: 'tr2', name: '品牌主视觉_旧版.jpg', type: 'image', scene: 'wave', size: 18.4 * MB, dims: '2560×1440', deletedAt: '昨天 16:20', daysLeft: 29, from: '重复审核' },
  { id: 'tr3', name: '城市夜景_低码率.mp4', type: 'video', scene: 'city', size: 0.84, dims: '1920×1080', deletedAt: '12-18 11:05', daysLeft: 28, from: '规则清理' }
];

const state = {
  view: 'review',
  review: {
    filter: 'all',
    query: '',
    activeGroupId: 'g1',
    groupChecks: new Set(),
    keepChoice: {},
    cleanup: {},
    resolved: new Set(),
    ignored: new Set(),
    lastScan: '12 分钟前',
    scanning: false
  },
  search: {
    mode: 'image',
    queryIndex: 0,
    scope: 'all',
    threshold: 82,
    dims: new Set(['构图', '主体', '色彩']),
    sort: 'score',
    loading: false,
    duration: '0.38',
    searchToken: 0,
    history: ['qc1', 'qc3', 'qc2', 'qi1']
  },
  queue: initialQueue.map((task) => ({ ...task, items: task.items.slice() })),
  nextTaskId: 1043,
  trash: initialTrash.map((item) => ({ ...item })),
  settings: {
    exact: true,
    visual: true,
    visualThreshold: 90,
    clip: true,
    minClip: 3,
    keepPolicy: 'quality'
  },
  modal: null,
  paletteIndex: 0
};

groups.forEach((g) => {
  const keep = g.items.find((item) => item.rec) || g.items[0];
  state.review.keepChoice[g.id] = keep.id;
  state.review.cleanup[g.id] = new Set(g.items.filter((item) => item.id !== keep.id).map((item) => item.id));
});

/* ------------------------------------------------------------------ */
/* Review                                                              */
/* ------------------------------------------------------------------ */

function getGroup(id) { return groups.find((g) => g.id === id) || null; }
function pendingGroups() { return groups.filter((g) => !state.review.resolved.has(g.id) && !state.review.ignored.has(g.id)); }
function getCleanupIds(g) {
  const keepId = state.review.keepChoice[g.id];
  const set = state.review.cleanup[g.id] || new Set();
  return g.items.filter((item) => item.id !== keepId && set.has(item.id)).map((item) => item.id);
}
function groupFreed(g) {
  const selected = new Set(getCleanupIds(g));
  return g.items.reduce((sum,it)=>sum+(selected.has(it.id)?it.size:0),0);
}
function matchLabel(g) {
  if (g.match === 'exact') return '完全一致';
  if (g.match === 'clip') return '片段重复';
  return `视觉相似 ${g.similarity}%`;
}

function activePendingGroup() {
  const pending = pendingGroups();
  let g = pending.find((item) => item.id === state.review.activeGroupId);
  if (!g && pending.length) {
    g = pending[0];
    state.review.activeGroupId = g.id;
  }
  return g || null;
}

function visibleGroups() {
  let list = pendingGroups();
  if (state.review.filter !== 'all') list = list.filter((g) => g.kind === state.review.filter);
  const q = state.review.query.trim().toLowerCase();
  if (q) list = list.filter((g) => (g.title + ' ' + g.items.map((item) => item.name).join(' ')).toLowerCase().includes(q));
  return list;
}

function updateSidebar() {
  const pending = pendingGroups();
  const reclaim = pending.reduce((sum, g) => sum + groupFreed(g), 0);
  const reviewBadge = $('#nav-review-count');
  reviewBadge.textContent = pending.length;
  reviewBadge.hidden = pending.length === 0;
  const trashBadge = $('#nav-trash-count');
  trashBadge.textContent = state.trash.length;
  trashBadge.hidden = state.trash.length === 0;
  const running = state.queue.filter((t) => t.status === 'running').length;
  const queueBadge = $('#nav-queue-count');
  queueBadge.textContent = running;
  queueBadge.hidden = running === 0;
  const storageFree = $('#storage-free');
  if (storageFree) storageFree.textContent = `可释放 ${formatSize(reclaim)}`;
}

function renderReviewMetrics() {
  const added = state.queue.filter(t=>t.time==='刚刚');
  const weekly = 12.4 + added.reduce((n,t)=>n+t.freed,0);
  const weeklyCount = 18 + added.reduce((n,t)=>n+t.files,0);
  const pending = pendingGroups();
  const files = pending.reduce((n, g) => n + g.items.length, 0);
  const cleanupFiles = pending.reduce((n, g) => n + getCleanupIds(g).length, 0);
  const reclaim = pending.reduce((n, g) => n + groupFreed(g), 0);
  const videos = pending.filter((g) => g.kind === 'video').length;
  const images = pending.length - videos;
  const metric = formatMetric(reclaim);
  const root = $('#review-metrics');
  root.innerHTML = `
    <div class="metric">
      <div class="metric-label">${ic('copy')}待审核分组</div>
      <div class="metric-value">${pending.length}<span class="unit">组</span></div>
      <div class="metric-foot">视频 ${videos} 组 · 图片 ${images} 组</div>
    </div>
    <div class="metric">
      <div class="metric-label">${ic('folder')}涉及文件</div>
      <div class="metric-value">${files}<span class="unit">个</span></div>
      <div class="metric-foot">其中 ${cleanupFiles} 个已勾选清理</div>
    </div>
    <div class="metric accent">
      <div class="metric-label">${ic('drive')}预计可释放</div>
      <div class="metric-value">${metric.value}<span class="unit">${metric.unit}</span></div>
      <div class="metric-foot">按当前选择实时计算</div>
    </div>
    <div class="metric">
      <div class="metric-label">${ic('shield')}本周已清理</div>
      <div class="metric-value">${weekly.toFixed(1)}<span class="unit">GB</span></div>
      <div class="metric-foot"><span class="up">${weeklyCount} 个文件</span> · 全部可回溯</div>
    </div>`;
}

function renderGroupChrome() {
  const pending = pendingGroups();
  const videos = pending.filter((g) => g.kind === 'video').length;
  const images = pending.length - videos;
  const note = $('#group-count-note');
  if (note) note.textContent = `${pending.length} 组待审核`;
  const tabs = $('#group-tabs');
  if (!tabs) return;
  $$('.tab', tabs).forEach((tab) => {
    const filter = tab.dataset.filter;
    tab.classList.toggle('active', filter === state.review.filter);
    const em = $('em', tab);
    if (em) em.textContent = filter === 'all' ? pending.length : filter === 'video' ? videos : images;
  });
}

function groupItemHTML(g) {
  const checked = state.review.groupChecks.has(g.id);
  const selected = state.review.activeGroupId === g.id;
  const total = g.items.reduce((n, item) => n + item.size, 0);
  return `
    <div class="group-item ${selected ? 'selected' : ''}" data-group="${g.id}" role="button" tabindex="0" aria-pressed="${selected}">
      <button class="gcheck ${checked ? 'checked' : ''}" data-action="toggle-group-check" data-group="${g.id}" aria-label="选择分组 ${esc(g.title)}" title="选择此分组">${ic('check')}</button>
      <div class="gthumb">
        <div class="scene" data-scene="${g.scene}"></div>
        <div class="scene back" data-scene="${g.items[1] ? g.items[1].scene : g.scene}"></div>
        <span class="gcount">${g.items.length}</span>
      </div>
      <div class="gmain">
        <div class="gtitle" title="${esc(g.title)}">${esc(g.title)}</div>
        <div class="gsub">${g.items.length} 个文件 · 共 ${formatSize(total)}</div>
        <div class="gmeta"><span class="badge ${g.match}">${matchLabel(g)}</span><span class="gtype">${g.kind === 'video' ? '视频' : '图片'}</span></div>
      </div>
      ${ic('chevron-right', 'gchev')}
    </div>`;
}

function updateSelectAllState() {
  const btn = $('#select-all-groups');
  if (!btn) return;
  const visible = visibleGroups();
  const all = visible.length > 0 && visible.every((g) => state.review.groupChecks.has(g.id));
  btn.classList.toggle('active', all);
  btn.title = all ? '取消全选当前列表' : '全选当前列表';
  btn.setAttribute('aria-label', btn.title);
}

function renderGroupList() {
  const list = $('#group-list');
  if (!list) return;
  const scroll = list.scrollTop;
  const visible = visibleGroups();
  if (!visible.length) {
    list.innerHTML = `
      <div class="list-empty">
        ${ic('search')}
        <strong>没有匹配的分组</strong>
        换个关键词，或清除当前筛选条件。<br>
        <button class="link-btn" data-action="clear-group-filter">清除筛选</button>
      </div>`;
  } else {
    list.innerHTML = visible.map(groupItemHTML).join('');
    hydrateScenes(list);
    list.scrollTop = scroll;
  }
  updateSelectAllState();
}

function fileCardHTML(g, item, keepId, cleanupIds) {
  const kept = item.id === keepId;
  const checked = !kept && cleanupIds.includes(item.id);
  const isVideo = g.kind === 'video';
  const specs = isVideo
    ? [['分辨率', item.dims], ['大小', formatSize(item.size)], ['时长', item.duration], ['编码', item.codec]]
    : [['分辨率', item.dims], ['大小', formatSize(item.size)], ['格式', item.fmt], ['色彩', item.codec]];
  return `
    <article class="file-card ${kept ? 'kept' : ''} ${checked ? 'checked' : ''}">
      <div class="fc-media">
        <div class="scene" data-scene="${item.scene}"></div>
        <button class="fc-check ${kept ? 'kept-mark' : ''} ${checked ? 'checked' : ''}" data-action="toggle-clean" data-item="${item.id}" ${kept ? 'disabled' : ''} aria-label="${kept ? '保留项，不参与清理' : '选择清理 ' + esc(item.name)}" title="${kept ? '保留项，不参与清理' : '选择清理'}">${ic('check')}</button>
        ${kept ? `<span class="fc-flag">${ic('check')}${item.rec ? '建议保留' : '保留项'}</span>` : ''}
        ${isVideo ? `<span class="fc-dur">${item.duration}</span>` : ''}
      </div>
      <div class="fc-body">
        <h3 class="fc-name" title="${esc(item.name)}">${esc(item.name)}</h3>
        <p class="fc-path" title="${esc(item.path)}">${esc(item.path)}</p>
        <div class="fc-specs">
          ${specs.map(([label, value]) => `<div class="fc-spec"><span>${label}</span><strong title="${esc(value)}">${esc(value)}</strong></div>`).join('')}
        </div>
        <div class="fc-foot">
          ${kept
            ? `<button class="keep-btn is-kept" disabled>${ic('check')}保留项</button>`
            : `<button class="keep-btn" data-action="set-keep" data-item="${item.id}">${ic('check')}设为保留</button>`}
          <button class="fc-preview" data-action="preview-item" data-item="${item.id}" aria-label="预览 ${esc(item.name)}" title="预览">${ic('eye')}</button>
        </div>
      </div>
    </article>`;
}

function evidenceHTML(g) {
  let evs = [];
  if (g.match === 'exact') {
    const first = g.items[0];
    evs = [
      { label: '内容指纹 · SHA-256', value: g.hash, mono: true, desc: '所有文件字节级完全一致，与文件名无关' },
      {
        label: g.kind === 'video' ? '分辨率 / 时长 / 码率' : '分辨率 / 格式 / 色彩',
        value: g.kind === 'video' ? `${first.dims} · ${first.duration}` : `${first.dims} · ${first.fmt}`,
        desc: g.kind === 'video' ? `${first.bitrate} · ${first.codec} · 文件大小一致` : `${first.codec} · 文件大小一致`
      },
      { label: '保留建议', value: g.keepShort, desc: g.keepReason }
    ];
  } else if (g.match === 'similar') {
    evs = [
      { label: '画面相似度', value: g.similarity.toFixed(1) + '%', desc: '构图、色彩与主体特征高度一致', meter: g.similarity },
      { label: '关键差异', value: g.diffValue, desc: g.diffNote },
      { label: '保留建议', value: g.keepShort, desc: g.keepReason }
    ];
  } else {
    evs = [
      { label: '片段重合范围', value: g.clipRange, mono: true, desc: g.clipNote },
      { label: '音频指纹', value: '一致 · 98.7%', desc: '对白与环境声完全重合', meter: 98.7, green: true },
      { label: '保留建议', value: '保留完整原片', desc: g.keepReason }
    ];
  }
  return `
    <section class="evidence">
      <div class="evidence-head">
        <h3>${ic('shield')}判定依据</h3>
        <span class="evidence-note">${ic('lock')}人工确认后才会执行清理</span>
      </div>
      <div class="evidence-grid">
        ${evs.map((ev) => `
          <div class="ev-item">
            <div class="ev-label">${ev.label}</div>
            <div class="ev-value ${ev.mono ? 'mono' : ''}">${ev.value}</div>
            ${ev.meter ? `<div class="meter ${ev.green ? 'green' : ''}"><i style="width:${Math.min(100, ev.meter)}%"></i></div>` : ''}
            <div class="ev-desc">${ev.desc}</div>
          </div>`).join('')}
      </div>
    </section>`;
}

function renderDetail(resetScroll = true) {
  const panel = $('#detail-panel');
  if (!panel) return;
  const prevScroll = resetScroll ? 0 : ($('.detail-scroll', panel) ? $('.detail-scroll', panel).scrollTop : 0);
  const pending = pendingGroups();
  const g = activePendingGroup();
  if (!g) {
    panel.innerHTML = `
      <div class="detail-empty">
        <div class="empty-icon">${ic('check-circle')}</div>
        <h3>全部重复组已处理完成</h3>
        <p>当前没有待审核的重复文件。已清理的文件会暂存在回收站，30 天内可随时恢复。</p>
        <div class="foot-actions">
          <button class="btn btn-outline btn-sm" data-view="queue">${ic('queue')}查看处理队列</button>
          <button class="btn btn-ghost btn-sm" data-view="search">${ic('scan')}去相似检索</button>
        </div>
      </div>`;
    return;
  }
  const idx = pending.findIndex((item) => item.id === g.id) + 1;
  const keepId = state.review.keepChoice[g.id];
  const cleanupIds = getCleanupIds(g);
  const freed = g.items.filter((item) => cleanupIds.includes(item.id)).reduce((sum, item) => sum + item.size, 0);
  const total = g.items.reduce((sum, item) => sum + item.size, 0);
  panel.innerHTML = `
    <div class="detail-scroll">
      <div class="detail-head">
        <div class="detail-kicker">
          <span class="idx">第 ${String(idx).padStart(2, '0')} 组 / 共 ${String(pending.length).padStart(2, '0')} 组</span>
          <span class="badge ${g.match}">${matchLabel(g)}</span>
          <span class="detail-type">${g.kind === 'video' ? '视频' : '图片'}</span>
        </div>
        <h2>${esc(g.title)}</h2>
        <div class="detail-sub"><span>${g.items.length} 个文件</span><span class="sep">·</span><span>共 ${formatSize(total)}</span><span class="sep">·</span><span>${esc(g.desc)}</span></div>
      </div>
      <div class="file-grid">
        ${g.items.map((item) => fileCardHTML(g, item, keepId, cleanupIds)).join('')}
      </div>
      ${evidenceHTML(g)}
    </div>
    <div class="detail-foot">
      <div class="foot-summary">
        ${cleanupIds.length
          ? `<span>将清理 <strong>${cleanupIds.length} 个文件</strong></span><span class="dot-sep"></span><span>保留 <strong>${g.items.length-cleanupIds.length} 个</strong></span><span class="dot-sep"></span><span>预计释放 <strong class="accent">${formatSize(freed)}</strong></span>`
          : `<span>未勾选清理项，所有文件均保留</span>`}
      </div>
      <div class="foot-actions">
        <button class="btn btn-ghost btn-sm" data-action="ignore-group" data-group="${g.id}">忽略此组</button>
        <button class="btn btn-accent btn-sm" data-action="confirm-current" data-group="${g.id}" ${cleanupIds.length === 0 ? 'disabled' : ''}>${ic('trash')}确认清理 ${cleanupIds.length} 项</button>
      </div>
    </div>`;
  hydrateScenes(panel);
  const scroller = $('.detail-scroll', panel);
  if (scroller) scroller.scrollTop = prevScroll;
}

function renderBatchBar() {
  const bar = $('#batch-bar');
  if (!bar) return;
  const layout = $('.review-layout');
  if (state.view !== 'review') {
    bar.hidden = true;
    bar.innerHTML = '';
    if (layout) layout.classList.remove('batch-active');
    return;
  }
  const selected = pendingGroups().filter((g) => state.review.groupChecks.has(g.id));
  if (!selected.length) {
    bar.hidden = true;
    bar.innerHTML = '';
    if (layout) layout.classList.remove('batch-active');
    return;
  }
  const files = selected.reduce((n, g) => n + getCleanupIds(g).length, 0);
  const freed = selected.reduce((n, g) => n + groupFreed(g), 0);
  bar.hidden = false;
  if (layout) layout.classList.add('batch-active');
  bar.innerHTML = `
    <div class="batch-info">
      <span>已选 <strong>${selected.length} 组</strong></span><span class="dot-sep"></span>
      <span>清理 <strong>${files} 个文件</strong></span><span class="dot-sep"></span>
      <span>预计释放 <strong class="accent">${formatSize(freed)}</strong></span>
    </div>
    <div class="batch-actions">
      <button class="btn btn-ghost btn-sm" data-action="clear-group-checks">取消选择</button>
      <button class="btn btn-accent btn-sm" data-action="confirm-batch" ${files === 0 ? 'disabled' : ''}>${ic('trash')}批量清理 ${selected.length} 组</button>
    </div>`;
}

function renderReview() {
  const pending = pendingGroups();
  if (!pending.some((g) => g.id === state.review.activeGroupId)) {
    state.review.activeGroupId = pending.length ? pending[0].id : null;
  }
  renderReviewMetrics();
  renderGroupChrome();
  renderGroupList();
  renderDetail(true);
  renderBatchBar();
  updateSidebar();
}

function selectGroup(id) {
  if (!pendingGroups().some((g) => g.id === id)) return;
  state.review.activeGroupId = id;
  $$('#group-list .group-item').forEach((el) => {
    const selected = el.dataset.group === id;
    el.classList.toggle('selected', selected);
    el.setAttribute('aria-pressed', String(selected));
  });
  renderDetail(true);
}

function toggleGroupCheck(gid, btn) {
  if (!pendingGroups().some((g) => g.id === gid)) return;
  if (state.review.groupChecks.has(gid)) state.review.groupChecks.delete(gid);
  else state.review.groupChecks.add(gid);
  if (btn) btn.classList.toggle('checked', state.review.groupChecks.has(gid));
  renderBatchBar();
  updateSelectAllState();
}

function toggleSelectAllVisible() {
  const visible = visibleGroups();
  if (!visible.length) return;
  const all = visible.every((g) => state.review.groupChecks.has(g.id));
  visible.forEach((g) => {
    if (all) state.review.groupChecks.delete(g.id);
    else state.review.groupChecks.add(g.id);
  });
  renderGroupList();
  renderBatchBar();
}

function toggleClean(itemId) {
  const g = activePendingGroup();
  if (!g) return;
  if (state.review.keepChoice[g.id] === itemId) return;
  const set = state.review.cleanup[g.id];
  if (set.has(itemId)) set.delete(itemId);
  else set.add(itemId);
  renderReviewMetrics();
  renderBatchBar();
  renderDetail(false);
  updateSidebar();
}

function setKeep(itemId) {
  const g = activePendingGroup();
  if (!g) return;
  const prev = state.review.keepChoice[g.id];
  if (prev === itemId) return;
  if (!g.items.some((item) => item.id === itemId)) return;
  state.review.keepChoice[g.id] = itemId;
  const set = state.review.cleanup[g.id];
  set.delete(itemId);
  if (prev) set.add(prev);
  renderReviewMetrics();
  renderBatchBar();
  renderDetail(false);
  updateSidebar();
}

function clearGroupFilter() {
  state.review.filter = 'all';
  state.review.query = '';
  const input = $('#group-search');
  if (input) input.value = '';
  renderGroupChrome();
  renderGroupList();
}

function ignoreGroup(gid) {
  const g = getGroup(gid);
  if (!g || !pendingGroups().some((item) => item.id === gid)) return;
  const snapshot = {
    ignored: new Set(state.review.ignored),
    activeGroupId: state.review.activeGroupId,
    groupChecks: new Set(state.review.groupChecks)
  };
  state.review.ignored.add(gid);
  state.review.groupChecks.delete(gid);
  const pending = pendingGroups();
  if (!pending.some((item) => item.id === state.review.activeGroupId)) {
    state.review.activeGroupId = pending.length ? pending[0].id : null;
  }
  renderReview();
  updateSidebar();
  showToast('已忽略此分组，不再提示重复', {
    undo: () => {
      state.review.ignored = snapshot.ignored;
      state.review.activeGroupId = snapshot.activeGroupId;
      state.review.groupChecks = snapshot.groupChecks;
      renderReview();
      updateSidebar();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

function currentQuery() {
  const list = queries[state.search.mode] || queries.image;
  return list[state.search.queryIndex] || list[0];
}

function findQueryById(id) {
  for (const mode of ['image', 'clip']) {
    const index = queries[mode].findIndex((q) => q.id === id);
    if (index >= 0) return { query: queries[mode][index], mode, index };
  }
  return null;
}

function computeSearch() {
  const q = currentQuery();
  let list = q.matches.map((m) => ({ ...assets[m.asset], assetId: m.asset, score: m.score, hit: m.hit || null }));
  if (state.search.scope === 'video') list = list.filter((r) => r.type === 'video');
  if (state.search.scope === 'image') list = list.filter((r) => r.type === 'image');
  list = list.filter((r) => r.score >= state.search.threshold);
  if (!list.length) return { all: [], top: null, rest: [] };
  const top = list.slice().sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))[0];
  const rest = list.filter((r) => r.assetId !== top.assetId);
  if (state.search.sort === 'score') rest.sort((a, b) => b.score - a.score);
  else if (state.search.sort === 'new') rest.sort((a, b) => b.date.localeCompare(a.date));
  else if (state.search.sort === 'size') rest.sort((a, b) => b.size - a.size);
  return { all: [top, ...rest], top, rest };
}

function renderHistoryChips() {
  const current = currentQuery();
  const ids = state.search.history.filter((id) => id !== current.id).slice(0, 3);
  const items = ids.map((id) => findQueryById(id)).filter(Boolean);
  if (!items.length) return '<span style="font-size:10.5px;color:var(--faint)">暂无历史记录</span>';
  return items.map(({ query }) => `
    <button class="history-chip" data-action="load-history" data-query="${query.id}" title="${esc(query.file)}">
      ${ic(query.mode === 'clip' ? 'film' : 'image')}<span>${esc(query.short)}</span>
    </button>`).join('');
}

function renderQueryPreview() {
  const q = currentQuery();
  if (state.search.mode !== 'clip') {
    return `
      <div class="query-dropzone">
        <div class="query-media">
          <div class="qm-stage">
            <div class="scene" data-scene="${q.scene}"></div>
            <div class="qm-top">
              <span class="glass-chip">${ic('image')}参考图片</span>
              <button class="btn-glass" data-action="cycle-query">${ic('upload')}替换图片</button>
            </div>
          </div>
          <div class="qm-cap">
            <div class="qm-cap-main"><strong>${esc(q.file)}</strong><span>${esc(q.meta)} · ${esc(q.desc)}</span></div>
            <span class="qm-hint">点击替换示例</span>
          </div>
        </div>
      </div>`;
  }
  const seg = q.segment;
  const left = (seg.start / seg.total) * 100;
  const width = ((seg.end - seg.start) / seg.total) * 100;
  const ticks = [0, Math.round(seg.total / 3), Math.round((seg.total * 2) / 3), seg.total].map(fmtClock);
  const frames = Array.from({ length: 6 }, () => `<div class="scene" data-scene="${q.scene}"></div>`).join('');
  return `
    <div class="query-dropzone">
      <div class="query-media">
        <div class="qm-stage">
          <div class="scene" data-scene="${q.scene}"></div>
          <div class="qm-top">
            <span class="glass-chip">${ic('film')}视频片段</span>
            <button class="btn-glass" data-action="cycle-query">${ic('upload')}替换视频</button>
          </div>
          <button class="qm-play" data-action="open-query-preview" aria-label="预览查询片段">${ic('play')}</button>
        </div>
        <div class="qm-cap">
          <div class="qm-cap-main"><strong>${esc(q.file)}</strong><span>${esc(q.meta)} · ${esc(q.desc)}</span></div>
        </div>
        <div class="clip-editor">
          <div class="clip-labels">
            <span>截取片段</span>
            <strong>${fmtClock(seg.start)} — ${fmtClock(seg.end)}<em>${seg.end - seg.start} 秒</em></strong>
          </div>
          <div class="clip-track">
            <div class="clip-frames">${frames}</div>
            <div class="clip-range" style="left:${left}%;width:${width}%"></div>
          </div>
          <div class="clip-ticks">${ticks.map((t) => `<span>${t}</span>`).join('')}</div>
          <div class="clip-note">${ic('info')}<span>按 ${seg.end - seg.start} 秒片段提取画面与音频指纹，可检索被截取、转码或混剪复用的镜头。</span></div>
        </div>
      </div>
    </div>`;
}

function syncSearchButton() {
  const btn = $('#run-search-btn');
  if (!btn) return;
  if (state.search.loading) {
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span><span>检索中…</span>`;
  } else {
    btn.disabled = false;
    btn.innerHTML = `${ic('scan')}<span>开始检索</span>`;
  }
}

function renderSearchControls() {
  const s = state.search;
  $$('#query-mode button').forEach(btn=>{
    const active=btn.dataset.mode===s.mode;
    btn.classList.toggle('active',active);
    btn.setAttribute('aria-selected',String(active));
  });
  if(s.mode==='photo')s.scope='image';
  $$('#scope-chips [data-scope]').forEach(btn=>btn.hidden=s.mode==='photo'&&btn.dataset.scope!=='image');
  $$('#scope-chips .chip').forEach((btn) => btn.classList.toggle('active', btn.dataset.scope === s.scope));
  const thresholdVal = $('#threshold-val');
  if (thresholdVal) thresholdVal.textContent = s.threshold + '%';
  const range = $('#threshold-range');
  if (range) {
    range.value = s.threshold;
    setRangeFill(range);
  }
  $$('#dimension-chips .chip').forEach((btn) => {
    const dim = btn.dataset.dim;
    const audio = dim === '音频';
    const active = s.dims.has(dim);
    btn.classList.toggle('active', active);
    btn.classList.toggle('dim-audio', audio);
    btn.classList.toggle('is-disabled', audio && s.mode !== 'clip' && !active);
    btn.title = audio && s.mode !== 'clip' ? '音频维度仅在片段搜片时生效' : '';
  });
  const clipExtra = $('#clip-extra');
  if (clipExtra) clipExtra.hidden = s.mode !== 'clip';
  const preview = $('#query-preview');
  if (preview) {
    preview.innerHTML = renderQueryPreview();
    hydrateScenes(preview);
  }
  const history = $('#history-chips');
  if (history) history.innerHTML = renderHistoryChips();
  const sort = $('#result-sort');
  if (sort && sort.value !== s.sort) sort.value = s.sort;
  syncSearchButton();
}

function dimBar(label, value) {
  return `<div class="tm-dim"><span>${label}<b>${value}%</b></span><div class="meter"><i style="width:${value}%"></i></div></div>`;
}

function topMatchHTML(top, q) {
  const isVideo = top.type === 'video';
  const hasHit = Boolean(top.hit);
  const dims = scoreDims(top.score);
  const pct = hasHit ? segPct(top.hit, top.duration) : null;
  let media = `
    <div class="scene" data-scene="${top.scene}"></div>
    <div class="tm-top">
      <span class="glass-chip">${ic(isVideo ? 'film' : 'image')}${isVideo ? '视频' : '图片'} · ${top.fmt}${isVideo ? ' · ' + top.duration : ''}</span>
      <span class="tm-rank">${hasHit ? '片段命中' : isVideo ? '同源视频' : top.isSelf ? '参考图本身' : top.exact ? '内容完全一致' : '相似图片'}</span>
    </div>`;
  if (hasHit) {
    media += `
      <button class="tm-play" data-action="open-result" data-id="${top.assetId}" aria-label="预览命中片段">${ic('play')}</button>
      <div class="tm-timeline">
        <div class="tm-track"><span class="hit" style="left:${pct.left}%;width:${pct.width}%"></span></div>
        <div class="tm-times"><span>00:00</span><span class="hit-label">命中 ${top.hit}</span><span>${top.duration}</span></div>
      </div>`;
  } else if (isVideo) {
    media += `
      <button class="tm-play" data-action="open-result" data-id="${top.assetId}" aria-label="预览视频">${ic('play')}</button>
      <div class="tm-media-note"><span class="glass-chip">${ic('film')}${top.dims} · ${top.duration}</span></div>`;
  } else {
    media += `
      <button class="tm-play is-eye" data-action="open-result" data-id="${top.assetId}" aria-label="查看大图">${ic('eye')}</button>
      <div class="tm-media-note"><span class="glass-chip">${ic('image')}${top.dims} · ${top.fmt}</span></div>`;
  }

  let body = `<div class="tm-body">
    <div class="tm-kicker">最佳匹配 · TOP MATCH<span class="tm-score"><strong>${top.score}</strong><span>% 相似</span></span></div>
    <h3>${esc(top.title)}</h3>
    <p class="tm-sub">${esc(top.folder)}<br>${top.dims}${isVideo ? ' · ' + top.duration : ''} · ${formatSize(top.size)} · 入库 ${top.date}</p>`;
  if (hasHit) {
    body += `
      <div class="hit-row">
        <span class="hit-pill">${ic('film')}命中片段 ${top.hit}</span>
        <span class="hit-pill plain">${ic('check')}音频指纹一致</span>
      </div>
      <div class="reason-chips">
        <span class="reason-chip">同源镜头</span><span class="reason-chip">构图一致</span><span class="reason-chip">色彩相似 ${dims.色彩}%</span>
      </div>`;
  } else {
    const reasons = isVideo
      ? ['场景语义接近', '主体对象相同', `色彩相似 ${dims.色彩}%`]
      : ['构图高度一致', '色彩分布接近', top.groupId ? '同源素材' : '同一场景'];
    body += `
      <div class="tm-dims">
        ${dimBar('画面构图', dims.构图)}${dimBar('色彩分布', dims.色彩)}${dimBar('主体对象', dims.主体)}
      </div>
      <div class="reason-chips">${reasons.map((t) => `<span class="reason-chip">${t}</span>`).join('')}</div>`;
  }
  const primaryLabel = hasHit ? '预览命中片段' : isVideo ? '预览视频' : '查看大图';
  body += `
    <div class="tm-actions">
      <button class="btn btn-dark btn-sm" data-action="open-result" data-id="${top.assetId}">${ic(hasHit || isVideo ? 'play' : 'eye')}${primaryLabel}</button>
      ${top.groupId ? `<button class="btn btn-outline btn-sm" data-action="goto-group" data-group="${top.groupId}">${ic('copy')}查看同源组</button>` : ''}
    </div>
  </div>`;
  return `<div class="top-match"><div class="tm-media">${media}</div>${body}</div>`;
}

function resultCardHTML(r) {
  const isVideo = r.type === 'video';
  const isClipQuery = currentQuery().mode === 'clip';
  const pct = r.hit ? segPct(r.hit, r.duration) : null;
  const meta = `${r.dims}${isVideo ? ' · ' + r.duration : ''} · ${formatSize(r.size)} · ${r.fmt}`;
  let footLeft;
  if (r.hit) {
    footLeft = `<span class="rc-hit"><span class="mini-track"><i style="left:${pct.left}%;width:${pct.width}%"></i></span>${r.hit}</span>`;
  } else {
    const tag = isVideo
      ? (isClipQuery ? '画面相似 · 非同一片段' : '画面相似 · 场景接近')
      : (isClipQuery ? '画面相似 · 同场景' : '画面相似 · 构图/色彩');
    footLeft = `<span class="rc-tag">${r.isSelf?'参考图本身':r.exact?'内容完全一致':tag}</span>`;
  }
  return `
    <article class="result-card" data-action="open-result" data-id="${r.assetId}" role="button" tabindex="0" aria-label="预览 ${esc(r.title)}，相似度 ${r.score}%">
      <div class="rc-media">
        <div class="scene" data-scene="${r.scene}"></div>
        <span class="rc-type">${ic(isVideo ? 'film' : 'image')}${isVideo ? '视频' : '图片'}</span>
        <span class="rc-score ${r.score >= 90 ? 'high' : ''}">${r.score}%</span>
        ${isVideo ? `<span class="rc-play">${ic('play')}</span><span class="rc-dur">${r.duration}</span>` : ''}
      </div>
      <div class="rc-body">
        <h4 class="rc-title" title="${esc(r.title)}">${esc(r.title)}</h4>
        <div class="rc-meta">${meta}</div>
        <div class="rc-foot">${footLeft}<span class="rc-open">查看${ic('arrow-up-right')}</span></div>
      </div>
    </article>`;
}

function skeletonHTML() {
  const cards = Array.from({ length: 3 }, () => `
    <div class="sk-card">
      <div class="sk-card-media skeleton"></div>
      <div class="sk-card-body">
        <div class="skeleton sk-line md"></div>
        <div class="skeleton sk-line sm"></div>
        <div class="skeleton sk-line"></div>
      </div>
    </div>`).join('');
  return `
    <div class="sk-top">
      <div class="sk-media skeleton"></div>
      <div class="sk-body">
        <div class="skeleton sk-line sm"></div>
        <div class="skeleton sk-line lg"></div>
        <div class="skeleton sk-line md"></div>
        <div class="skeleton sk-line"></div>
        <div class="skeleton sk-line chips"></div>
        <div class="skeleton sk-line sm"></div>
      </div>
    </div>
    <div class="results-subhead"><h3>其他相似结果</h3><span>比对中…</span></div>
    <div class="results-grid">${cards}</div>`;
}

function renderSearchResults() {
  const s = state.search;
  const summary = $('#results-summary');
  const root = $('#search-results');
  if (!summary || !root) return;
  if (s.loading) {
    summary.textContent = '正在提取画面指纹并比对 12,480 个素材…';
    root.innerHTML = skeletonHTML();
    return;
  }
  const res = computeSearch();
  const total = res.all.length;
  if (!total) {
    summary.textContent = `没有相似度 ≥ ${s.threshold}% 的素材 · 已检索 12,480 个素材`;
    root.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${ic('scan')}</div>
        <h3>没有符合条件的素材</h3>
        <p>${s.mode==='photo'?'试试降低相似度阈值，或换一张参考图片。':'当前相似度阈值 '+s.threshold+'% 或检索范围过窄。可以降低阈值，或切换为全部素材后重试。'}</p>
        <button class="btn btn-outline btn-sm" data-action="reset-search-filters">${ic('refresh')}重置筛选条件</button>
      </div>`;
    return;
  }
  summary.textContent = `找到 ${total} 个相似结果 · 用时 ${s.duration}s · 已检索 12,480 个素材`;
  root.innerHTML = topMatchHTML(res.top, currentQuery())
    + (res.rest.length
      ? `<div class="results-subhead"><h3>其他相似结果</h3><span>${res.rest.length} 个</span></div><div class="results-grid">${res.rest.map(resultCardHTML).join('')}</div>`
      : `<div class="results-subhead"><h3>其他相似结果</h3><span>当前阈值下没有更多结果</span></div>`);
  hydrateScenes(root);
}

function renderSearch() {
  renderSearchControls();
  renderSearchResults();
}

function runSearch() {
  const s = state.search;
  s.searchToken += 1;
  const token = s.searchToken;
  s.loading = true;
  syncSearchButton();
  renderSearchResults();
  setTimeout(() => {
    if (token !== s.searchToken) return;
    s.loading = false;
    s.duration = (0.34 + Math.random() * 0.12).toFixed(2);
    const q = currentQuery();
    s.history = [q.id, ...s.history.filter((id) => id !== q.id)];
    renderSearchControls();
    renderSearchResults();
  }, 760);
}

function setQueryMode(mode) {
  if (state.search.mode === mode) return;
  state.search.mode = mode;
  state.search.queryIndex = 0;
  state.search.scope = mode === 'photo' ? 'image' : 'all';
  if (mode === 'clip') state.search.dims.add('音频');
  else state.search.dims.delete('音频');
  renderSearchControls();
  runSearch();
}

function cycleQuery() {
  const list = queries[state.search.mode] || queries.image;
  state.search.queryIndex = (state.search.queryIndex + 1) % list.length;
  renderSearchControls();
  runSearch();
}

function loadHistoryQuery(id) {
  const found = findQueryById(id);
  if (!found) return;
  state.search.mode = found.mode;
  state.search.queryIndex = found.index;
  state.search.scope = 'all';
  if (found.mode === 'clip') state.search.dims.add('音频');
  else state.search.dims.delete('音频');
  renderSearchControls();
  runSearch();
}

function resetSearchFilters(showMessage = true) {
  const s = state.search;
  s.scope = s.mode === 'photo' ? 'image' : 'all';
  s.hideSelf = false;
  s.threshold = 82;
  s.sort = 'score';
  s.dims = new Set(s.mode === 'clip' ? ['构图', '主体', '色彩', '音频'] : ['构图', '主体', '色彩']);
  renderSearchControls();
  renderSearchResults();
  if (showMessage) showToast('检索条件已重置为默认值');
}

/* ------------------------------------------------------------------ */
/* Queue / Trash / Settings                                            */
/* ------------------------------------------------------------------ */

function renderQueue() {
  const totalFreed = state.queue.reduce((n, t) => n + t.freed, 0);
  const totalFiles = state.queue.reduce((n, t) => n + t.files, 0);
  const metric = formatMetric(totalFreed);
  const metrics = $('#queue-metrics');
  if (metrics) {
    metrics.innerHTML = `
      <div class="metric">
        <div class="metric-label">${ic('drive')}累计释放空间</div>
        <div class="metric-value">${metric.value}<span class="unit">${metric.unit}</span></div>
        <div class="metric-foot">全部来自人工确认的清理</div>
      </div>
      <div class="metric">
        <div class="metric-label">${ic('copy')}已清理文件</div>
        <div class="metric-value">${totalFiles}<span class="unit">个</span></div>
        <div class="metric-foot">均可查看完整文件明细</div>
      </div>
      <div class="metric">
        <div class="metric-label">${ic('queue')}清理任务</div>
        <div class="metric-value">${state.queue.length}<span class="unit">条</span></div>
        <div class="metric-foot">可回溯操作人与时间</div>
      </div>
      <div class="metric accent">
        <div class="metric-label">${ic('undo')}回收站可恢复</div>
        <div class="metric-value">${state.trash.length}<span class="unit">项</span></div>
        <div class="metric-foot">30 天内可恢复原目录</div>
      </div>`;
  }
  const note = $('#queue-count-note');
  if (note) note.textContent = `${state.queue.length} 条记录`;
  const body = $('#queue-body');
  if (body) {
    body.innerHTML = state.queue.map((t) => {
      const status = t.status === 'running'
        ? `<div class="progress-cell"><div class="progress"><i style="width:${t.progress || 0}%"></i></div><span class="mono">${t.progress || 0}%</span></div>`
        : `<span class="status-pill done"><span class="status-dot"></span>已完成</span>`;
      return `
        <tr>
          <td>
            <div class="task-cell">
              <div class="task-ico">${ic(t.status === 'running' ? 'refresh' : 'check-circle')}</div>
              <div class="task-title"><strong title="${esc(t.title)}">${esc(t.title)}</strong><span>${t.id} · ${esc(t.note)}</span></div>
            </div>
          </td>
          <td>${t.files} 个文件</td>
          <td class="freed-cell">${formatSize(t.freed)}</td>
          <td>${esc(t.operator)}</td>
          <td>${esc(t.time)}</td>
          <td>${status}</td>
          <td><button class="btn btn-ghost btn-sm" data-action="view-task" data-task="${t.id}">查看${ic('chevron-right')}</button></td>
        </tr>`;
    }).join('');
  }
  updateSidebar();
}

function renderTrash() {
  const grid = $('#trash-grid');
  if (!grid) return;
  const note = $('#trash-count-note');
  if (note) note.textContent = `${state.trash.length} 个项目`;
  const restoreAll = $('#restore-all-btn');
  if (restoreAll) restoreAll.disabled = state.trash.length === 0;
  if (!state.trash.length) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="empty-icon">${ic('trash')}</div>
        <h3>回收站是空的</h3>
        <p>经人工确认清理的文件会暂存在这里，30 天内可随时恢复到原目录。</p>
        <button class="btn btn-outline btn-sm" data-view="review">${ic('copy')}返回重复审核</button>
      </div>`;
    updateSidebar();
    return;
  }
  grid.innerHTML = state.trash.map((t) => `
    <article class="trash-card">
      <div class="trash-media">
        <div class="scene" data-scene="${t.scene}"></div>
        <span class="glass-chip trash-type">${ic(t.type === 'video' ? 'film' : 'image')}${t.type === 'video' ? '视频' : '图片'}</span>
        <span class="trash-size">${formatSize(t.size)}</span>
      </div>
      <div class="trash-body">
        <h3 title="${esc(t.name)}">${esc(t.name)}</h3>
        <div class="trash-meta">${t.dims} · ${formatSize(t.size)} · 来自${esc(t.from)}</div>
        <div class="trash-expire">${ic('clock')}删除于 ${esc(t.deletedAt)} · ${t.daysLeft} 天后自动清除</div>
        <div class="trash-foot">
          <span class="trash-from">暂存于回收站</span>
          <button class="btn btn-outline btn-sm" data-action="restore-trash" data-id="${t.id}">${ic('undo')}恢复到原目录</button>
        </div>
      </div>
    </article>`).join('');
  hydrateScenes(grid);
  updateSidebar();
}

function restoreTrash(id) {
  const idx = state.trash.findIndex((t) => t.id === id);
  if (idx < 0) return;
  const [item] = state.trash.splice(idx, 1);
  renderTrash();
  renderQueue();
  showToast(`已恢复 ${esc(item.name)} 到原目录`);
}

function restoreAllTrash() {
  if (!state.trash.length) return;
  const count = state.trash.length;
  state.trash = [];
  renderTrash();
  renderQueue();
  showToast(`已恢复 ${count} 个文件到原目录`);
}

function renderSettings() {
  const s = state.settings;
  const root = $('#settings-root');
  if (!root) return;
  const policyText = { quality: '画质优先', earliest: '最早入库', shallow: '目录最浅' }[s.keepPolicy];
  const activeRules = [s.exact ? '内容指纹' : null, s.visual ? '视觉相似' : null, s.clip ? '片段重复' : null].filter(Boolean);
  const policies = [
    ['quality', '画质优先（推荐）', '保留分辨率、码率或色彩空间最高的版本；同等画质时保留修改时间最早的版本。'],
    ['earliest', '最早入库', '保留最早加入素材库的版本，适合需要追溯创作时间的团队。'],
    ['shallow', '目录最浅', '保留路径层级最浅、命名最规范的版本，适合整理归档目录。']
  ];
  root.innerHTML = `
    <div class="settings-grid">
      <div>
        <div class="panel setting-card">
          <div class="setting-head"><h2>判定规则</h2><p>系统会同时运行内容指纹与视觉特征比对，命中任意规则的素材将进入待审核分组。</p></div>
          <div class="setting-row">
            <div class="setting-info"><strong>完全一致检测（SHA-256）</strong><span>识别字节级完全相同的文件，不受文件名与所在目录影响。</span></div>
            <button class="switch ${s.exact ? 'on' : ''}" data-action="toggle-setting" data-key="exact" role="switch" aria-checked="${s.exact}" aria-label="完全一致检测"></button>
          </div>
          <div class="setting-row">
            <div class="setting-info">
              <strong>视觉相似检测</strong><span>识别同一画面经过压缩、裁切、调色或转码后的相似版本。</span>
              <div class="inline-slider">
                <input type="range" id="setting-visual-threshold" min="80" max="99" step="1" value="${s.visualThreshold}" aria-label="视觉相似阈值" ${s.visual ? '' : 'disabled'}>
                <output id="setting-visual-out">${s.visualThreshold}%</output>
              </div>
            </div>
            <button class="switch ${s.visual ? 'on' : ''}" data-action="toggle-setting" data-key="visual" role="switch" aria-checked="${s.visual}" aria-label="视觉相似检测"></button>
          </div>
          <div class="setting-row">
            <div class="setting-info">
              <strong>片段重复检测</strong><span>识别被截取、转码或混剪复用的镜头，同时比对画面与音频指纹。</span>
              <div class="inline-slider">
                <span style="font-size:11px;color:var(--muted)">最短片段时长</span>
                <select id="setting-min-clip" class="mini-select" aria-label="最短片段时长" ${s.clip ? '' : 'disabled'}>
                  ${[2, 3, 4, 5].map((n) => `<option value="${n}" ${s.minClip === n ? 'selected' : ''}>${n} 秒</option>`).join('')}
                </select>
              </div>
            </div>
            <button class="switch ${s.clip ? 'on' : ''}" data-action="toggle-setting" data-key="clip" role="switch" aria-checked="${s.clip}" aria-label="片段重复检测"></button>
          </div>
        </div>
        <div class="panel setting-card">
          <div class="setting-head"><h2>保留与清理策略</h2><p>每个重复组默认保留 1 个版本，其余版本生成清理建议，由你确认后执行。</p></div>
          <div class="radio-cards">
            ${policies.map(([key, title, desc]) => `
              <button class="radio-card ${s.keepPolicy === key ? 'active' : ''}" data-action="set-policy" data-policy="${key}">
                <span class="radio-dot"></span>
                <span><strong>${title}</strong><span>${desc}</span></span>
              </button>`).join('')}
          </div>
        </div>
      </div>
      <div>
        <div class="panel setting-card">
          <div class="setting-head"><h2>安全策略</h2><p>清理动作始终保留人工确认与可恢复缓冲。</p></div>
          <div class="setting-row">
            <div class="setting-info"><strong>清理前必须人工确认</strong><span>系统只生成保留建议与清理清单，不会自动执行删除。</span></div>
            <button class="switch on" disabled role="switch" aria-checked="true" aria-label="清理前必须人工确认"></button>
          </div>
          <div class="setting-row">
            <div class="setting-info"><strong>移入回收站，30 天内可恢复</strong><span>清理后的文件保留在回收站中，可一键恢复到原目录。</span></div>
            <button class="switch on" disabled role="switch" aria-checked="true" aria-label="移入回收站"></button>
          </div>
        </div>
        <div class="rule-preview">
          <div class="rp-label">当前生效策略预览</div>
          <p>扫描时同时启用 <strong>${activeRules.length ? activeRules.join('、') : '基础扫描'}</strong>${s.visual ? `（相似阈值 ${s.visualThreshold}%）` : ''}${s.clip ? `（最短片段 ${s.minClip} 秒）` : ''}。每组默认保留 <strong>${policyText}</strong> 版本，所有清理均需<strong>人工确认</strong>后移入回收站。</p>
        </div>
        <div class="setting-save"><button class="btn btn-dark" data-action="save-settings">${ic('check')}保存规则</button></div>
      </div>
    </div>`;
  const range = $('#setting-visual-threshold');
  if (range) {
    setRangeFill(range);
    range.addEventListener('input', (e) => {
      state.settings.visualThreshold = Number(e.target.value);
      const out = $('#setting-visual-out');
      if (out) out.textContent = state.settings.visualThreshold + '%';
      setRangeFill(e.target);
    });
  }
  const clipSelect = $('#setting-min-clip');
  if (clipSelect) {
    clipSelect.addEventListener('change', (e) => {
      state.settings.minClip = Number(e.target.value);
    });
  }
}

/* ------------------------------------------------------------------ */
/* Modals, toasts, palette                                             */
/* ------------------------------------------------------------------ */

function openModalRoot(html) {
  const root = $('#modal-root');
  if (!root) return;
  root.innerHTML = html;
  document.body.classList.add('modal-open');
}

function closeModal() {
  const root = $('#modal-root');
  if (root) root.innerHTML = '';
  if (state.modal && state.modal.type !== 'palette') state.modal = null;
  if (!document.querySelector('#palette-root .palette')) document.body.classList.remove('modal-open');
}

function pmBar(label, value) {
  return `<div class="pm-bar-row"><span>${label}</span><div class="meter"><i style="width:${value}%"></i></div><b>${value}%</b></div>`;
}

function openAssetModal(asset, opts = {}) {
  const { score = null, hit = null, isQuery = false } = opts;
  const isVideo = asset.type === 'video';
  const pct = hit ? segPct(hit, asset.duration) : null;
  const dims = score !== null ? scoreDims(score) : null;
  state.modal = { type: 'asset' };

  let media = `<div class="scene" data-scene="${asset.scene}"></div><button class="pm-close" data-action="close-modal" aria-label="关闭预览">${ic('x')}</button>`;
  if (isVideo) media += `<button class="tm-play pm-play" data-action="toggle-play" aria-label="播放或暂停">${ic('play')}</button>`;
  if (hit) {
    media += `
      <div class="pm-media-foot">
        <div class="pm-timeline">
          <div class="tm-track"><span class="hit" style="left:${pct.left}%;width:${pct.width}%"></span></div>
          <div class="tm-times"><span>00:00</span><span class="hit-label">命中 ${hit}</span><span>${asset.duration}</span></div>
        </div>
      </div>`;
  } else {
    media += `<div class="pm-media-foot"><div class="pm-caption"><span class="glass-chip">${ic(isVideo ? 'film' : 'image')}${isVideo ? asset.dims + ' · ' + asset.duration : asset.dims + ' · ' + asset.fmt}</span></div></div>`;
  }

  const metaParts = [asset.dims, isVideo ? asset.duration : null, formatSize(asset.size), asset.fmt, asset.date ? '入库 ' + asset.date : null].filter(Boolean).join(' · ');
  const bars = dims
    ? `<div class="pm-bars">${pmBar('画面构图', dims.构图)}${pmBar('色彩分布', dims.色彩)}${pmBar('主体对象', dims.主体)}${hit ? pmBar('音频指纹', dims.音频) : ''}</div>`
    : '';
  const scoreBlock = score !== null
    ? `<div class="pm-score-row"><div class="pm-score-big">${score}%</div><div class="pm-score-text"><strong>${hit ? '命中片段 ' + hit : '综合相似度'}</strong><span>${hit ? '画面构图、主体与音频指纹均高度一致' : '基于构图、色彩与主体特征计算'}</span></div></div>`
    : '';
  const groupBlock = asset.groupId
    ? `<div class="pm-group-note">${ic('copy')}<span>该素材属于待审核重复组，可前往对照保留项与判定依据。</span></div>`
    : '';
  const actions = [
    asset.groupId ? `<button class="btn btn-dark btn-sm" data-action="goto-group" data-group="${asset.groupId}">${ic('copy')}打开同源审核组</button>` : '',
    isQuery ? `<button class="btn btn-accent btn-sm" data-action="run-search-from-modal">${ic('scan')}${isVideo ? '用此片段检索' : '用此图检索'}</button>` : '',
    `<button class="btn btn-outline btn-sm" data-action="close-modal">关闭预览</button>`
  ].join('');

  openModalRoot(`
    <div class="modal-backdrop" data-close="modal">
      <div class="modal preview-modal" role="dialog" aria-modal="true" aria-label="${esc(asset.title)} 预览">
        <div class="pm-media">${media}</div>
        <div class="pm-body">
          <div class="tm-kicker">${isQuery ? '查询素材 · 示例' : '素材预览'}${score !== null ? `<span class="tm-score"><strong>${score}</strong><span>% 相似</span></span>` : ''}</div>
          <h3>${esc(asset.title)}</h3>
          <div class="pm-meta">${asset.folder ? esc(asset.folder) + '<br>' : ''}${metaParts}</div>
          ${scoreBlock}
          ${bars}
          ${groupBlock}
          <div class="pm-actions">${actions}</div>
        </div>
      </div>
    </div>`);
  hydrateScenes($('#modal-root'));
}

function openQueryPreview() {
  const q = currentQuery();
  const isClip = q.mode === 'clip';
  const seg = q.segment;
  const asset = {
    assetId: q.id,
    title: q.file,
    type: isClip ? 'video' : 'image',
    scene: q.scene,
    duration: isClip ? fmtClock(seg.total) : null,
    dims: q.dims,
    size: q.size,
    fmt: q.fmt,
    date: '刚刚',
    folder: '/检索/参考素材/',
    groupId: null,
    hit: isClip ? `${fmtClock(seg.start)}–${fmtClock(seg.end)}` : null
  };
  openAssetModal(asset, { score: null, hit: asset.hit, isQuery: true });
}

function openResultModal(assetId) {
  const res = computeSearch();
  let item = res.all.find((r) => r.assetId === assetId);
  if (!item) {
    const a = assets[assetId];
    if (!a) return;
    item = { ...a, assetId, score: null, hit: null };
  }
  openAssetModal(item, { score: item.score !== undefined ? item.score : null, hit: item.hit || null, isQuery: false });
}

function openConfirmModal(groupIds) {
  const available=new Map(pendingGroups().map(g=>[g.id,g]));
  const items = [];
  const chosenGroups = [];
  groupIds.forEach((id) => {
    const g = available.get(id);
    if (!g) return;
    const removeIds = getCleanupIds(g);
    if (!removeIds.length) return;
    chosenGroups.push(g);
    removeIds.forEach((itemId) => {
      const it = g.items.find((x) => x.id === itemId);
      if (it) items.push({ ...it, type: g.kind });
    });
  });
  if (!items.length) {
    showToast('所选分组没有需要清理的文件');
    return;
  }
  const freed = items.reduce((n, it) => n + it.size, 0);
  state.modal = { type: 'cleanup', groupIds: chosenGroups.map((g) => g.id) };
  const shown = items.slice(0, 5);
  const more = items.length - shown.length;
  openModalRoot(`
    <div class="modal-backdrop" data-close="modal">
      <div class="confirm-modal" role="dialog" aria-modal="true" aria-label="确认清理">
        <div class="cm-icon">${ic('trash')}</div>
        <h3>确认清理 ${items.length} 个重复文件？</h3>
        <p>只移动已勾选的文件，所有未勾选版本均保留。请最后核对以下文件。</p>
        <div class="cm-summary">
          <span class="cm-stat">处理分组 <strong>${chosenGroups.length} 组</strong></span>
          <span class="cm-stat">清理文件 <strong>${items.length} 个</strong></span>
          <span class="cm-stat">预计释放 <strong class="accent">${formatSize(freed)}</strong></span>
        </div>
        <div class="cm-files">
          ${shown.map((it) => `
            <div class="cm-file">
              <div class="cm-thumb"><div class="scene" data-scene="${it.scene}"></div></div>
              <div class="cm-file-info"><strong>${esc(it.name)}</strong><span>${esc(it.path)}</span></div>
              <span class="cm-file-size">${formatSize(it.size)}</span>
            </div>`).join('')}
          ${more > 0 ? `<div class="cm-more">另有 ${more} 个文件，确认后可在处理队列查看完整列表</div>` : ''}
        </div>
        <div class="cm-notice">${ic('shield')}<span>文件只会移入回收站，30 天内可随时恢复到原目录；不会立即永久删除。</span></div>
        <div class="cm-actions">
          <button class="btn btn-ghost btn-sm" data-action="close-modal">再核对一下</button>
          <button class="btn btn-accent btn-sm" data-action="confirm-cleanup">${ic('trash')}确认移入回收站</button>
        </div>
      </div>
    </div>`);
  hydrateScenes($('#modal-root'));
}

function confirmCleanup(btn) {
  if (!state.modal || state.modal.type !== 'cleanup' || btn.dataset.busy) return;
  const modalRef = state.modal;
  const ids = modalRef.groupIds.slice();
  btn.dataset.busy = '1';
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span>正在移入回收站…`;
  setTimeout(() => {
    if (state.modal !== modalRef) return;
    closeModal();
    applyCleanup(ids);
  }, 620);
}

function applyCleanup(ids) {
  const snapshot = {
    resolved: new Set(state.review.resolved),
    activeGroupId: state.review.activeGroupId,
    groupChecks: new Set(state.review.groupChecks),
    cleanup: {},
    queue: state.queue.slice(),
    trash: state.trash.slice(),
    nextTaskId: state.nextTaskId
  };
  const removedAll = [];
  const processed = [];
  ids.forEach((gid) => {
    const g = getGroup(gid);
    if (!g) return;
    const removeIds = getCleanupIds(g);
    if (!removeIds.length) return;
    snapshot.cleanup[gid] = new Set(state.review.cleanup[gid] || []);
    removeIds.forEach((itemId) => {
      const it = g.items.find((x) => x.id === itemId);
      if (it) removedAll.push({ ...it, type: g.kind });
    });
    state.review.resolved.add(gid);
    state.review.groupChecks.delete(gid);
    processed.push(g);
  });
  if (!removedAll.length) return;
  const freed = removedAll.reduce((n, it) => n + it.size, 0);
  const stamp = Date.now();
  removedAll.forEach((it, i) => {
    state.trash.unshift({
      id: `tr-${stamp}-${i}`,
      name: it.name,
      type: it.type,
      scene: it.scene,
      size: it.size,
      dims: it.dims,
      deletedAt: '刚刚',
      daysLeft: 30,
      from: '重复审核'
    });
  });
  const taskTitle = processed.length > 1
    ? `${processed.length} 组重复 · 清理 ${removedAll.length} 个文件`
    : removedAll.length === 1
      ? removedAll[0].name
      : `${removedAll[0].name} 等 ${removedAll.length} 个文件`;
  state.queue.unshift({
    id: `T-${state.nextTaskId++}`,
    title: taskTitle,
    note: `${processed.length} 组重复 · 人工确认清理`,
    files: removedAll.length,
    freed,
    operator: '林知夏',
    time: '刚刚',
    status: 'done',
    items: removedAll.map((it) => ({ name: it.name, scene: it.scene, type: it.type, size: it.size, path: it.path }))
  });
  const pending = pendingGroups();
  if (!pending.some((g) => g.id === state.review.activeGroupId)) {
    state.review.activeGroupId = pending.length ? pending[0].id : null;
  }
  renderReview();
  renderQueue();
  renderTrash();
  updateSidebar();
  const msg = processed.length > 1
    ? `已处理 ${processed.length} 组，清理 ${removedAll.length} 个文件，释放 ${formatSize(freed)}`
    : `已清理 ${removedAll.length} 个文件，释放 ${formatSize(freed)}，已移入回收站`;
  showToast(msg, {
    undo: () => {
      state.review.resolved = snapshot.resolved;
      state.review.activeGroupId = snapshot.activeGroupId;
      state.review.groupChecks = snapshot.groupChecks;
      Object.entries(snapshot.cleanup).forEach(([gid, set]) => {
        state.review.cleanup[gid] = new Set(set);
      });
      state.queue = snapshot.queue;
      state.trash = snapshot.trash;
      state.nextTaskId = snapshot.nextTaskId;
      renderReview();
      renderQueue();
      renderTrash();
      updateSidebar();
      showToast('已撤销本次清理，文件回到待审核分组');
    }
  });
}

function openTaskModal(taskId) {
  const task = state.queue.find((t) => t.id === taskId);
  if (!task) return;
  state.modal = { type: 'task' };
  const more = task.files - task.items.length;
  openModalRoot(`
    <div class="modal-backdrop" data-close="modal">
      <div class="confirm-modal task-modal" role="dialog" aria-modal="true" aria-label="清理记录">
        <div class="cm-icon">${ic('check-circle')}</div>
        <h3>${esc(task.title)}</h3>
        <p>${task.id} · ${esc(task.note)} · ${esc(task.time)} 由 ${esc(task.operator)} 执行</p>
        <div class="cm-summary">
          <span class="cm-stat">清理文件 <strong>${task.files} 个</strong></span>
          <span class="cm-stat">释放空间 <strong class="accent">${formatSize(task.freed)}</strong></span>
          <span class="cm-stat">状态 <strong>已完成</strong></span>
        </div>
        <div class="cm-files">
          ${task.items.map((it) => `
            <div class="cm-file">
              <div class="cm-thumb"><div class="scene" data-scene="${it.scene}"></div></div>
              <div class="cm-file-info"><strong>${esc(it.name)}</strong><span>${esc(it.path || '')}</span></div>
              <span class="cm-file-size">${formatSize(it.size || 0)}</span>
            </div>`).join('')}
          ${more > 0 ? `<div class="cm-more">另有 ${more} 个文件未展开</div>` : ''}
        </div>
        <div class="cm-actions"><button class="btn btn-dark btn-sm" data-action="close-modal">关闭</button></div>
      </div>
    </div>`);
  hydrateScenes($('#modal-root'));
}

function showToast(message, opts = {}) {
  const root = $('#toast-root');
  if (!root) return;
  while (root.children.length >= 3) root.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span class="toast-icon">${ic('check')}</span><span class="toast-msg">${message}</span>${opts.undo ? '<button class="toast-undo" type="button">撤销</button>' : ''}`;
  root.appendChild(el);
  let timer = setTimeout(() => dismissToast(el), opts.duration || 5600);
  function dismissToast(node) {
    if (!node.isConnected) return;
    node.classList.add('out');
    setTimeout(() => node.remove(), 220);
  }
  if (opts.undo) {
    const undoBtn = $('.toast-undo', el);
    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        clearTimeout(timer);
        opts.undo();
        dismissToast(el);
      });
    }
  }
}

function palettePages() {
  return [
    { view: 'review', title: '重复审核', sub: '逐组对比并确认保留项', icon: 'copy', meta: `${pendingGroups().length} 组`, keywords: '重复 审核 去重 保留 清理 duplicate review' },
    { view: 'search', title: '相似检索', sub: '以图搜图、以图搜片、片段搜片', icon: 'scan', meta: '以图 / 片段', keywords: '相似 检索 以图搜图 以图搜片 图片 片段 search' },
    { view: 'queue', title: '处理队列', sub: '查看清理记录与操作留痕', icon: 'queue', meta: `${state.queue.length} 条`, keywords: '处理 队列 记录 历史 queue' },
    { view: 'trash', title: '回收站', sub: '恢复 30 天内清理的文件', icon: 'trash', meta: `${state.trash.length} 项`, keywords: '回收站 恢复 删除 trash' },
    { view: 'settings', title: '规则与设置', sub: '判定阈值、保留策略与安全策略', icon: 'sliders', meta: '规则', keywords: '规则 设置 阈值 策略 settings' }
  ];
}

function openPalette() {
  if (state.modal) return;
  state.modal = { type: 'palette' };
  state.paletteIndex = 0;
  const root = $('#palette-root');
  root.innerHTML = `
    <div class="modal-backdrop palette-backdrop" data-close="palette">
      <div class="palette" role="dialog" aria-modal="true" aria-label="全局搜索">
        <div class="palette-input">
          ${ic('search')}
          <input id="palette-input" type="text" placeholder="搜索页面、素材或哈希…" autocomplete="off" spellcheck="false">
          <kbd>Esc</kbd>
        </div>
        <div class="palette-list" id="palette-list"></div>
        <div class="palette-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 打开</span><span><kbd>Esc</kbd> 关闭</span></div>
      </div>
    </div>`;
  document.body.classList.add('modal-open');
  renderPaletteList('');
  const input = $('#palette-input');
  if (!input) return;
  input.focus();
  input.addEventListener('input', () => {
    state.paletteIndex = 0;
    renderPaletteList(input.value);
  });
  input.addEventListener('keydown', (e) => {
    const items = $$('#palette-list .palette-item');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      state.paletteIndex = (state.paletteIndex + delta + items.length) % items.length;
      items.forEach((it, i) => it.classList.toggle('active', i === state.paletteIndex));
      items[state.paletteIndex].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const active = $('#palette-list .palette-item.active') || items[0];
      if (active) active.click();
    }
  });
}

function closePalette() {
  const root = $('#palette-root');
  if (root) root.innerHTML = '';
  if (state.modal && state.modal.type === 'palette') state.modal = null;
  if (!$('#modal-root .modal-backdrop')) document.body.classList.remove('modal-open');
}

function renderPaletteList(query) {
  const list = $('#palette-list');
  if (!list) return;
  const q = query.trim().toLowerCase();
  const pages = palettePages().filter((p) => !q || (p.title + ' ' + p.sub + ' ' + p.keywords).toLowerCase().includes(q));
  const assetList = Object.values(assets)
    .filter((a) => !q || (a.title + ' ' + a.folder + ' ' + a.fmt + ' ' + (a.groupId || '')).toLowerCase().includes(q))
    .slice(0, q ? 8 : 6);
  let html = '';
  if (pages.length) {
    html += '<div class="palette-group-label">页面</div>';
    pages.forEach((p) => {
      html += `
        <button class="palette-item" type="button" data-palette-view="${p.view}">
          <span class="pi-ico">${ic(p.icon)}</span>
          <span class="pi-main"><strong>${p.title}</strong><span>${p.sub}</span></span>
          <span class="pi-meta">${p.meta}</span>
        </button>`;
    });
  }
  if (assetList.length) {
    html += '<div class="palette-group-label">素材</div>';
    assetList.forEach((a) => {
      html += `
        <button class="palette-item" type="button" data-palette-asset="${a.id}">
          <span class="pi-ico"><div class="scene" data-scene="${a.scene}"></div></span>
          <span class="pi-main"><strong>${esc(a.title)}</strong><span>${a.type === 'video' ? '视频' : '图片'} · ${a.dims}${a.duration ? ' · ' + a.duration : ''} · ${formatSize(a.size)}</span></span>
          <span class="pi-meta">${a.date.slice(5)}</span>
        </button>`;
    });
  }
  if (!html) html = `<div class="palette-empty">没有找到与「${esc(query)}」相关的内容</div>`;
  list.innerHTML = html;
  hydrateScenes(list);
  const first = $('.palette-item', list);
  if (first) first.classList.add('active');
}

/* ------------------------------------------------------------------ */
/* Actions & navigation                                                */
/* ------------------------------------------------------------------ */

const VIEW_TITLES = { review: '重复审核', search: '相似检索', queue: '处理队列', trash: '回收站', settings: '规则与设置' };

function navigate(view) {
  if (!VIEW_TITLES[view]) return;
  state.view = view;
  $$('.nav-item[data-view]').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === view));
  $$('.view').forEach((sec) => sec.classList.toggle('active', sec.id === 'view-' + view));
  const crumb = $('#crumb-current');
  if (crumb) crumb.textContent = VIEW_TITLES[view];
  renderBatchBar();
  if (view === 'review') renderReview();
  else if (view === 'search') renderSearch();
  else if (view === 'queue') renderQueue();
  else if (view === 'trash') renderTrash();
  else if (view === 'settings') renderSettings();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function gotoGroup(gid) {
  const g = getGroup(gid);
  if (!g) return;
  if (state.review.resolved.has(gid)) {
    closeModal();
    showToast('该分组已完成清理，可在处理队列查看完整记录');
    return;
  }
  if (state.review.ignored.has(gid)) {
    closeModal();
    showToast('该分组已被忽略，不再提示重复');
    return;
  }
  closeModal();
  state.review.filter = 'all';
  state.review.query = '';
  const input = $('#group-search');
  if (input) input.value = '';
  state.review.activeGroupId = gid;
  navigate('review');
  const row = document.querySelector(`.group-item[data-group="${gid}"]`);
  if (row) row.scrollIntoView({ block: 'nearest' });
}

function previewActiveItem(itemId) {
  const g = activePendingGroup();
  if (!g) return;
  const it = g.items.find((x) => x.id === itemId);
  if (!it) return;
  openAssetModal({ ...it, title: it.name, type: g.kind, folder: it.path, groupId: null }, { score: null, hit: null });
}

function toggleMediaPlay(btn) {
  const media = btn.closest('.pm-media');
  if (!media) return;
  const playing = media.classList.toggle('playing');
  btn.innerHTML = ic(playing ? 'pause' : 'play');
  btn.setAttribute('aria-label', playing ? '暂停' : '播放');
}

function rescan() {
  if (state.review.scanning) return;
  const btn = $('#rescan-btn');
  const status = $('#scan-status');
  state.review.scanning = true;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span><span>扫描中…</span>`;
  if (status) status.textContent = '正在扫描 12,480 个素材…';
  setTimeout(() => {
    state.review.scanning = false;
    state.review.lastScan = '刚刚';
    btn.disabled = false;
    btn.innerHTML = `${ic('refresh')}<span>重新扫描</span>`;
    if (status) status.textContent = '最近扫描：刚刚';
    showToast(`扫描完成，当前待审核 ${pendingGroups().length} 组，未发现新增重复`);
  }, 1500);
}

function handleImport(e) {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  const status = $('#scan-status');
  if (status) status.textContent = `已加入扫描队列 · ${files.length} 个新文件`;
  showToast(`已添加 ${files.length} 个文件到扫描队列，预计 1 分钟内完成（演示）`);
  e.target.value = '';
}

function handleAction(action, el, event) {
  switch (action) {
    case 'set-query-mode':
      setQueryMode(el.dataset.mode);
      break;
    case 'cycle-query':
      cycleQuery();
      break;
    case 'open-query-preview':
      openQueryPreview();
      break;
    case 'set-scope':
      state.search.scope = el.dataset.scope;
      $$('#scope-chips .chip').forEach((btn) => btn.classList.toggle('active', btn.dataset.scope === state.search.scope));
      renderSearchResults();
      break;
    case 'toggle-dim': {
      const dim = el.dataset.dim;
      if (dim === '音频' && state.search.mode !== 'clip') {
        showToast('音频维度仅在「片段搜片」时生效');
        break;
      }
      if (state.search.dims.has(dim)) state.search.dims.delete(dim);
      else state.search.dims.add(dim);
      el.classList.toggle('active', state.search.dims.has(dim));
      el.classList.remove('is-disabled');
      break;
    }
    case 'load-history':
      loadHistoryQuery(el.dataset.query);
      break;
    case 'reset-search-filters':
      resetSearchFilters(false);
      break;
    case 'open-result':
      openResultModal(el.dataset.id);
      break;
    case 'goto-group':
      gotoGroup(el.dataset.group);
      break;
    case 'run-search-from-modal':
      closeModal();
      if (state.view !== 'search') navigate('search');
      runSearch();
      break;
    case 'close-modal':
      closeModal();
      break;
    case 'toggle-play':
      toggleMediaPlay(el);
      break;
    case 'toggle-group-check':
      toggleGroupCheck(el.dataset.group, el);
      break;
    case 'clear-group-filter':
      clearGroupFilter();
      break;
    case 'clear-group-checks':
      state.review.groupChecks.clear();
      renderGroupList();
      renderBatchBar();
      break;
    case 'confirm-batch':
      openConfirmModal(Array.from(state.review.groupChecks));
      break;
    case 'confirm-current':
      openConfirmModal([el.dataset.group || state.review.activeGroupId]);
      break;
    case 'toggle-clean':
      toggleClean(el.dataset.item);
      break;
    case 'set-keep':
      setKeep(el.dataset.item);
      break;
    case 'preview-item':
      previewActiveItem(el.dataset.item);
      break;
    case 'ignore-group':
      ignoreGroup(el.dataset.group);
      break;
    case 'confirm-cleanup':
      confirmCleanup(el);
      break;
    case 'view-task':
      openTaskModal(el.dataset.task);
      break;
    case 'restore-trash':
      restoreTrash(el.dataset.id);
      break;
    case 'toggle-setting':
      state.settings[el.dataset.key] = !state.settings[el.dataset.key];
      renderSettings();
      break;
    case 'set-policy':
      state.settings.keepPolicy = el.dataset.policy;
      renderSettings();
      break;
    case 'save-settings':
      showToast('规则已保存，将在下次扫描时生效');
      break;
    default:
      break;
  }
}

function onDocumentClick(e) {
  const viewBtn = e.target.closest('[data-view]');
  if (viewBtn) {
    navigate(viewBtn.dataset.view);
    return;
  }
  const paletteView = e.target.closest('[data-palette-view]');
  if (paletteView) {
    const view = paletteView.dataset.paletteView;
    closePalette();
    navigate(view);
    return;
  }
  const paletteAsset = e.target.closest('[data-palette-asset]');
  if (paletteAsset) {
    const id = paletteAsset.dataset.paletteAsset;
    closePalette();
    const a = assets[id];
    if (a) openAssetModal(a, { score: null, hit: null });
    return;
  }
  if (e.target.matches && e.target.matches('[data-close="modal"]')) {
    closeModal();
    return;
  }
  if (e.target.matches && e.target.matches('[data-close="palette"]')) {
    closePalette();
    return;
  }
  const actEl = e.target.closest('[data-action]');
  if (actEl) handleAction(actEl.dataset.action, actEl, e);
}

function onDocumentKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!state.modal) openPalette();
    return;
  }
  if (e.key === 'Escape') {
    if (state.modal && state.modal.type === 'palette') closePalette();
    else if (state.modal) closeModal();
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('result-card')) {
    e.preventDefault();
    e.target.click();
  }
}

function bindEvents() {
  const groupSearch = $('#group-search');
  if (groupSearch) {
    groupSearch.addEventListener('input', (e) => {
      state.review.query = e.target.value;
      renderGroupList();
    });
  }
  const tabs = $('#group-tabs');
  if (tabs) {
    tabs.addEventListener('click', (e) => {
      const tab = e.target.closest('.tab');
      if (!tab) return;
      state.review.filter = tab.dataset.filter;
      renderGroupChrome();
      const visible = visibleGroups();
      if (visible.length && !visible.some((g) => g.id === state.review.activeGroupId)) {
        state.review.activeGroupId = visible[0].id;
        renderDetail(true);
      }
      renderGroupList();
    });
  }
  const selectAll = $('#select-all-groups');
  if (selectAll) selectAll.addEventListener('click', toggleSelectAllVisible);

  const list = $('#group-list');
  if (list) {
    list.addEventListener('click', (e) => {
      if (e.target.closest('[data-action]')) return;
      const item = e.target.closest('.group-item');
      if (item) selectGroup(item.dataset.group);
    });
    list.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('[data-action]')) return;
      const item = e.target.closest('.group-item');
      if (item) {
        e.preventDefault();
        selectGroup(item.dataset.group);
      }
    });
  }

  const rescanBtn = $('#rescan-btn');
  if (rescanBtn) rescanBtn.addEventListener('click', rescan);
  const importBtn = $('#top-import-btn');
  const importInput = $('#import-input');
  if (importBtn && importInput) {
    importBtn.addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', handleImport);
  }
  const paletteBtn = $('#open-palette');
  if (paletteBtn) paletteBtn.addEventListener('click', openPalette);
  const notif = $('#notif-btn');
  if (notif) notif.addEventListener('click', () => showToast('暂无新通知，素材库同步正常'));
  const workspace = $('#workspace-btn');
  if (workspace) workspace.addEventListener('click', () => showToast('当前工作区：星野内容工作室 · 品牌素材库'));
  const userMore = $('#user-more-btn');
  if (userMore) userMore.addEventListener('click', () => showToast('林知夏 · 内容资产管理员 · 在线'));

  const runBtn = $('#run-search-btn');
  if (runBtn) runBtn.addEventListener('click', runSearch);
  const threshold = $('#threshold-range');
  if (threshold) {
    threshold.addEventListener('input', (e) => {
      state.search.threshold = Number(e.target.value);
      const out = $('#threshold-val');
      if (out) out.textContent = state.search.threshold + '%';
      setRangeFill(e.target);
      renderSearchResults();
    });
  }
  const sort = $('#result-sort');
  if (sort) {
    sort.addEventListener('change', (e) => {
      state.search.sort = e.target.value;
      renderSearchResults();
    });
  }
  const clearQuery = $('#clear-query-btn');
  if (clearQuery) clearQuery.addEventListener('click', () => resetSearchFilters(true));
  const exportBtn = $('#export-log-btn');
  if (exportBtn) exportBtn.addEventListener('click', () => showToast('已导出处理记录（演示数据）'));
  const restoreAll = $('#restore-all-btn');
  if (restoreAll) restoreAll.addEventListener('click', restoreAllTrash);

  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onDocumentKeydown);
}

function init() {
  bindEvents();
  renderReview();
  renderSearch();
  renderQueue();
  renderTrash();
  renderSettings();
  navigate('review');
}

document.addEventListener('DOMContentLoaded', init);
