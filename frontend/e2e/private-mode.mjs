// Test de bout en bout du mode Prive dans un vrai Chromium. Voir le README (section Tests).
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu','--use-angle=swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--unsafely-treat-insecure-origin-as-secure=http://localhost:3000'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type()==='error') errors.push('console: ' + m.text().slice(0,200)); });
const requests = [];
page.on('request', r => requests.push(r.url()));
const writes = [];
page.on('request', r => { if (r.method() !== 'GET' && !r.url().startsWith('http://localhost')) writes.push(r.method()+' '+r.url()); });
await page.goto('http://localhost:3000/prive', { waitUntil: 'networkidle' });
console.log('title:', await page.title(), '| webgpu:', await page.evaluate(() => 'gpu' in navigator));
await page.setInputFiles('input[type=file]', ['/t/zorbex.pdf']);
try { await page.waitForSelector('text=Que veux-tu savoir', { timeout: 240000 }); }
catch (e) { console.log('TIMEOUT. texte page:', (await page.innerText('body')).slice(0,500)); console.log('envois non-GET vers l exterieur:', writes.length ? writes.join(', ') : 'aucun');
console.log('erreurs:', errors.join('\n')); process.exit(1); }
const info = await page.evaluate(() => new Promise(res => {
  const r = indexedDB.open('docmind-private', 1);
  r.onsuccess = () => { const q = r.result.transaction('chunks').objectStore('chunks').getAll();
    q.onsuccess = () => res(q.result.map(c => ({page:c.page, dim:c.embedding.length, text:c.content.slice(0,50)}))); };
}));
console.log('chunks stockes:', JSON.stringify(info));
const input = page.locator('#question');
if (await input.isEnabled()) {
  await input.fill('Quelle est la capitale du Japon ?'); await input.press('Enter');
  await page.waitForSelector('text=ne contiennent pas cette information', { timeout: 60000 });
  console.log('refus hors sujet: OK');
} else console.log('chat desactive (pas de WebGPU), refus non teste');
const external = [...new Set(requests.map(u => new URL(u).host))].filter(h => !h.startsWith("localhost"));
console.log('hotes externes contactes:', external.join(', ') || 'aucun');
console.log('envois non-GET vers l exterieur:', writes.length ? writes.join(', ') : 'aucun');
console.log('erreurs:', errors.length ? errors.join('\n') : 'aucune');
await browser.close();
