// Life Ledger · 统一图标集 v3（邮票章风格，参考图1/图7）
// 约定：48×48 viewBox。每个图标 = 亮色圆角"邮票章"芯片（内圈齿孔虚线）+ 对比色粗圆头图形。
// 色板与全站统一：宝蓝 / 亮黄 / 米白 / 粉 / 绿 / 青 / 红 / 墨黑。
// 放射状星星装饰保持否决。

const INK = '#1a1c22';
const CREAM = '#f4f0e2';

// 芯片：亮色底 + 内圈齿孔虚线（像一张小邮票）
const chip = (c, dash = 'rgba(255,255,255,.8)') =>
  `<rect x="2" y="2" width="44" height="44" rx="11" fill="${c}"/>` +
  `<rect x="5.5" y="5.5" width="37" height="37" rx="8" fill="none" stroke="${dash}" stroke-width="1.3" stroke-dasharray="3.2 3.2"/>`;

// 粗圆头线条（对比色图形）
const G = (col, w = 3.4) => `stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none"`;

export const LIFE_ICONS = [
  { name: '在家', c: '#f23d8f', fg: CREAM, svg: chip('#f23d8f') + `<path d="M14 24.5 24 14.5l10 10" ${G(CREAM)}/><path d="M17 23v11h14V23" ${G(CREAM)}/><path d="M21.5 34v-5.5a2.5 2.5 0 0 1 5 0V34" ${G(CREAM, 2.8)}/>` },
  { name: '工作', c: '#2b3cd8', fg: CREAM, svg: chip('#2b3cd8') + `<rect x="14.5" y="19" width="19" height="13" rx="2.5" ${G(CREAM)}/><path d="M20 19v-3.2a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2V19" ${G(CREAM)}/><path d="M22 25.5h4" ${G(CREAM, 2.8)}/>` },
  { name: '咖啡', c: '#7fd6c2', fg: INK, svg: chip('#7fd6c2', 'rgba(26,28,34,.5)') + `<path d="M15 21h17v8.5a6.5 6.5 0 0 1-6.5 6.5h-4A6.5 6.5 0 0 1 15 29.5z" ${G(INK)}/><path d="M32 24c4-.4 4.6 4.6 0 5.4" ${G(INK, 2.8)}/><path d="M20.5 17c-1.2-1.6 1.2-2.4.2-4M26.5 17c-1.2-1.6 1.2-2.4.2-4" ${G(INK, 2.6)}/>` },
  { name: '晴天出游', c: '#ffd93b', fg: INK, svg: chip('#ffd93b', 'rgba(26,28,34,.45)') + `<circle cx="24" cy="25" r="6.5" ${G(INK)}/><path d="M24 12.5v3.5M24 34v3.5M11.5 25H15M33 25h3.5M15 16l2.5 2.5M30.5 31.5 33 34M33 16l-2.5 2.5M17.5 31.5 15 34" ${G(INK, 2.8)}/>` },
  { name: '飞行', c: '#2b3cd8', fg: CREAM, svg: chip('#2b3cd8') + `<path d="M11 26 37 14.5 28 34.5 23.5 27z" ${G(CREAM)}/><path d="M23.5 27 37 14.5" ${G(CREAM, 2.6)}/>` },
  { name: '拍照', c: '#f23d8f', fg: CREAM, svg: chip('#f23d8f') + `<rect x="12.5" y="18" width="23" height="16" rx="3.5" ${G(CREAM)}/><path d="M19 18 21 14.5h6L29 18" ${G(CREAM, 2.8)}/><circle cx="24" cy="26" r="4.6" ${G(CREAM, 2.8)}/>` },
  { name: '旅行', c: '#2f9e5b', fg: CREAM, svg: chip('#2f9e5b') + `<rect x="14.5" y="18.5" width="19" height="15" rx="3" ${G(CREAM)}/><path d="M20.5 18.5v-2.7a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2.7" ${G(CREAM, 2.8)}/><path d="M19.5 22.5v7M28.5 22.5v7" ${G(CREAM, 2.6)}/>` },
  { name: '外出', c: '#ffd93b', fg: INK, svg: chip('#ffd93b', 'rgba(26,28,34,.45)') + `<path d="M24 14.5a9.5 9.5 0 0 1 9.5 9.5h-19A9.5 9.5 0 0 1 24 14.5z" ${G(INK)}/><path d="M24 24v9a2.6 2.6 0 0 1-5.2 0" ${G(INK, 2.8)}/>` },
  { name: '朋友相聚', c: '#f23d8f', fg: CREAM, svg: chip('#f23d8f') + `<circle cx="18" cy="19" r="4.2" ${G(CREAM)}/><path d="M10.5 33c0-4.8 3.3-7.7 7.5-7.7s7.5 2.9 7.5 7.7" ${G(CREAM)}/><circle cx="31" cy="18" r="3.6" ${G(CREAM, 3)}/><path d="M28.5 26.5c4.6-.9 8.5 1.8 9 6.5" ${G(CREAM, 3)}/>` },
  { name: '聚餐', c: '#e8442e', fg: CREAM, svg: chip('#e8442e') + `<path d="M17 14v6.5a2.6 2.6 0 0 0 5.2 0V14M19.6 20.5V34" ${G(CREAM)}/><path d="M30 14c4.2 5.4 3.8 11.4-.8 14.6V34" ${G(CREAM)}/>` },
  { name: '自然', c: '#2f9e5b', fg: CREAM, svg: chip('#2f9e5b') + `<path d="M11.5 32.5 20 19.5l5.5 8.5 3.5-5 7.5 9.5z" ${G(CREAM)}/><circle cx="33" cy="16" r="3" ${G(CREAM, 2.8)}/>` },
  { name: '购物', c: '#f23d8f', fg: CREAM, svg: chip('#f23d8f') + `<path d="M15.5 19.5h17l-1.3 13.4a2.6 2.6 0 0 1-2.6 2.4h-9.2a2.6 2.6 0 0 1-2.6-2.4z" ${G(CREAM)}/><path d="M19.5 22.5v-5.7a4.5 4.5 0 0 1 9 0v5.7" ${G(CREAM, 2.8)}/>` },
  { name: '阅读', c: '#2b3cd8', fg: CREAM, svg: chip('#2b3cd8') + `<path d="M24 18c-2.8-2.2-6.8-2.7-10-1.6v16.4c3.2-1.1 7.2-.6 10 1.6 2.8-2.2 6.8-2.7 10-1.6V16.4c-3.2-1.1-7.2-.6-10 1.6z" ${G(CREAM, 3)}/><path d="M24 18v16" ${G(CREAM, 2.6)}/>` },
  { name: '特别的日子', c: '#e8442e', fg: CREAM, svg: chip('#e8442e') + `<path d="M15.5 32.5h17v-6h-17z" ${G(CREAM)}/><path d="M17 26.5v-4h14v4" ${G(CREAM)}/><path d="M24 22.5v-4" ${G(CREAM, 2.8)}/><path d="M24 15.5c1.4-1.3.4-3-.1-4-1.1 1.3-1.8 2.9.1 4z" fill="${'#ffd93b'}" stroke="#ffd93b" stroke-width="1.6" stroke-linejoin="round"/>` },
  { name: '看电影', c: '#7fd6c2', fg: INK, svg: chip('#7fd6c2', 'rgba(26,28,34,.5)') + `<rect x="13.5" y="22" width="21" height="11.5" rx="2.5" ${G(INK)}/><path d="M14.5 21.5l2.8-6 14.6 4-1 2.7" ${G(INK, 2.8)}/><path d="M20 17.2l2.6 4.6M26 19l2.6 4.6" ${G(INK, 2.6)}/>` },
  { name: '花与植物', c: '#2f9e5b', fg: CREAM, svg: chip('#2f9e5b') + `<path d="M24 33V22" ${G(CREAM)}/><circle cx="24" cy="17.5" r="3" ${G(CREAM, 2.8)}/><path d="M24 22c-5.4.4-7.4-2.2-7.4-5.4 3.9-.4 7 1.5 7.4 5.4z" ${G(CREAM, 2.6)}/><path d="M24 19.5c5.4.4 7.4-2.2 7.4-5.4-3.9-.4-7 1.5-7.4 5.4z" ${G(CREAM, 2.6)}/><path d="M17.5 33h13l-1.5 6h-10z" ${G(CREAM, 2.8)}/>` },
];

// 消费分类 → 图标序号
export const CATEGORY_ICON = { '餐饮': 9, '交通': 4, '购物': 11, '居家': 0, '娱乐': 14, '旅行': 6, '学习资料': 15, '其他': 15 };

// 分类配色（全站统一邮票色板）
export const CAT_COLORS = ['#f23d8f', '#2b3cd8', '#ffd93b', '#2f9e5b', '#7fd6c2', '#e8442e', '#a9b7f2', '#b9b6a8'];

// 彩色文件夹（双层轮廓 + 错位标签，配色换邮票色板）
export const FOLDER_COLORS = ['#ffd93b', '#f9b8d4', '#9fe3d0', '#b5e08c', '#a9b7f2', '#f6c39a'];

export const FOLDER_SVG = `
<symbol id="folder" viewBox="0 0 64 48">
  <path d="M9 6.5h15.5l5 6H58a3 3 0 0 1 3 3V40a2.5 2.5 0 0 1-2.5 2.5H9z" fill="var(--folder-back,${CREAM})" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
  <path d="M4 13.5h21l5 6H59a2.5 2.5 0 0 1 2.5 2.5V40a3 3 0 0 1-3 3H4z" fill="var(--folder,#ffd93b)" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
  <circle cx="53" cy="30" r="1.6" fill="${INK}" opacity=".5"/>
</symbol>`;

// 邮戳装饰（图7）：双圈 + 环形文字 + 日期 + 右侧波浪销票线
export const POSTMARK_SVG = `
<symbol id="postmark" viewBox="0 0 132 68">
  <circle cx="34" cy="34" r="28" fill="none" stroke="${CREAM}" stroke-width="2.2"/>
  <circle cx="34" cy="34" r="21.5" fill="none" stroke="${CREAM}" stroke-width="1.1"/>
  <path id="pm-arc" d="M34 17.5 a16.5 16.5 0 1 1 -0.02 0" fill="none"/>
  <text font-size="6.6" fill="${CREAM}" font-family="ui-monospace,Consolas,monospace" letter-spacing="1.6" font-weight="700"><textPath href="#pm-arc">LIFE LEDGER ★ MY LIFE ★</textPath></text>
  <text x="34" y="33" text-anchor="middle" font-size="8.4" font-weight="800" fill="${CREAM}" font-family="ui-monospace,Consolas,monospace">15 X</text>
  <text x="34" y="43" text-anchor="middle" font-size="7" fill="${CREAM}" font-family="ui-monospace,Consolas,monospace">2026</text>
  <path d="M68 24q7-5 14 0t14 0t14 0" fill="none" stroke="${CREAM}" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M68 34q7-5 14 0t14 0t14 0" fill="none" stroke="${CREAM}" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M68 44q7-5 14 0t14 0t14 0" fill="none" stroke="${CREAM}" stroke-width="2.4" stroke-linecap="round"/>
</symbol>`;

// 生成页面级 <defs>
export function iconDefs() {
  const syms = LIFE_ICONS.map((ic, i) => `<symbol id="li-${i}" viewBox="0 0 48 48">${ic.svg}</symbol>`).join('');
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${syms}${FOLDER_SVG}${POSTMARK_SVG}</defs></svg>`;
}

// 引用某个生活图标（邮票章）
export const useIcon = (i, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 48 48" aria-hidden="true"><use href="#li-${i}"/></svg>`;

// 引用文件夹造型
export const useFolder = (color) => `<svg class="folder-art" viewBox="0 0 64 48" aria-hidden="true" style="--folder:${color}"><use href="#folder"/></svg>`;

// 引用邮戳装饰
export const usePostmark = (cls = '') => `<svg class="postmark ${cls}" viewBox="0 0 132 68" aria-hidden="true"><use href="#postmark"/></svg>`;
