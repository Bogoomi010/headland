// 시험용 VM 에서 도는 Headland 의 웹뷰에 CDP 로 붙어 인자를 차례로 처리 (호스트에서 돌림).
// 사용: CDP_HOST=<게스트 IP>:9223 node cdp.mjs '<JS 식>' 'shot:<png>' 'move:x,y' 'key:F5' 'size:400,760' ...
// 기본은 메인 창. CDP_WIN=opener 처럼 주면 그 창(?win=opener).
import { writeFileSync } from 'node:fs';
const host = process.env.CDP_HOST;
const want = process.env.CDP_WIN;
const list = await (await fetch(`http://${host}/json`)).json();
const page = list.find((t) => t.type === 'page' && (want ? t.url.includes('win=' + want) : !t.url.includes('win=')));
if (!page) { console.log('NO PAGE', list.map((t) => t.url)); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params) => new Promise((res) => { pending.set(++id, res); ws.send(JSON.stringify({ id, method, params })); });
const timeout = setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 15000);
for (const arg of process.argv.slice(2)) {
  if (arg.startsWith('move:')) {
    const [x, y] = arg.slice(5).split(',').map(Number);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    console.log('moved ' + x + ',' + y);
  } else if (arg.startsWith('size:')) {
    // size:400,760 처럼 화면 크기를 흉내 냄 (좁은 창 확인용. 이 실행이 끝나면 풀림)
    const [width, height] = arg.slice(5).split(',').map(Number);
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    console.log('size ' + width + ',' + height);
  } else if (arg.startsWith('key:')) {
    // key:F5 처럼 키 이름 하나 (가상 키 코드는 F1~F12 만 계산)
    const key = arg.slice(4);
    const ev = { key, code: key, windowsVirtualKeyCode: 111 + Number(key.slice(1)) };
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...ev });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...ev });
    console.log('key ' + key);
  } else if (arg.startsWith('shot:')) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(arg.slice(5), Buffer.from(r.result.data, 'base64'));
    console.log('saved ' + arg.slice(5));
  } else {
    const r = await send('Runtime.evaluate', { expression: arg, awaitPromise: true, returnByValue: true });
    console.log(JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails ?? r));
  }
}
clearTimeout(timeout);
process.exit(0);
