// 把每個遊戲範本的預設設定（GK.config({...})）轉成標準 JSON，給 App 產生「主題包」用。
// 用法：node assistant/tools/tplmeta.js   （改了範本的預設內容後要重跑；CI 打包前也會自動跑）
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'src', 'main', 'assets', 'templates');
const out = {};
for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.js')).sort()) {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  const k = s.indexOf('GK.config(');
  if (k < 0) throw new Error(f + ': 找不到 GK.config(');
  const a = k + 'GK.config('.length;
  let d = 0, i = a, q = null, end = -1;
  for (; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') q = c;
    else if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) { end = i; break; } }
  }
  if (end < 0) throw new Error(f + ': 設定的大括號沒有對起來');
  const obj = (0, eval)('(' + s.slice(a, end + 1) + ')');
  if (!obj || typeof obj.title !== 'string') throw new Error(f + ': 設定沒有 title');
  out[f.replace(/\.js$/, '')] = obj;
}
fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(out));
console.log('meta.json:', Object.keys(out).join(', '));
