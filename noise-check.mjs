// Which of the three noises (canvas, audio, ClientRects) makes Fingerprint.com flag the window, on fresh cloud
// Windows machines with the released 159 kernel (prism29) and the switches a new window gets (n9_kbase).
//   node noise-check.mjs <out.txt> <group,group,...>
// Each run: a new temporary profile (removed afterwards), direct connection, no IP written anywhere.
import { spawn } from 'node:child_process'
import { appendFileSync, readFileSync, readdirSync } from 'node:fs'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const KERNEL = process.env.PRISM_EXE
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const base = JSON.parse(readFileSync(new URL('./base-groups.json', import.meta.url), 'utf8'))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
// The new window as the launcher starts it: all three noises off (--disable-spoofing=canvas,audio,clientrects,gpu;
// gpu because a cloud machine has no graphics card). Each group turns noises back on the way the launcher does.
const NEW = base.n9_kbase
const spoofOff = (list, extra = []) => [...NEW.filter((a) => !a.startsWith('--disable-spoofing=')), `--disable-spoofing=${list}`, ...extra]
const AUDIO = '--fingerprinting-audio-noise'
const RECTS = '--fingerprinting-client-rects-noise'
const GAIN = '--fingerprinting-audio-noise=gain'
const seedB = (args) => args.map((a) => a.startsWith('--fingerprint=') ? '--fingerprint=413902657' : a)
export const GROUPS = {
  chrome: { exe: CHROME, args: base.real159_s },
  off: { exe: KERNEL, args: NEW },
  audio: { exe: KERNEL, args: spoofOff('canvas,clientrects,gpu', [AUDIO]) },
  canvas: { exe: KERNEL, args: spoofOff('audio,clientrects,gpu') },
  rects: { exe: KERNEL, args: spoofOff('canvas,audio,gpu', [RECTS]) },
  all: { exe: KERNEL, args: spoofOff('gpu', [AUDIO, RECTS]) },
  // Round 2 (test kernel with --fingerprinting-audio-noise=gain: the whole buffer scaled a little instead of single moved
  // samples). Seed B moves the samples away from zero where seed A (the new window's) moves them towards it.
  audio2: { exe: KERNEL, args: seedB(spoofOff('canvas,clientrects,gpu', [AUDIO])) },
  gain: { exe: KERNEL, args: spoofOff('canvas,clientrects,gpu', [GAIN]) },
  gain2: { exe: KERNEL, args: seedB(spoofOff('canvas,clientrects,gpu', [GAIN])) },
  allgain: { exe: KERNEL, args: spoofOff('gpu', [RECTS, GAIN]) },
  // Round 4 (released kernel): canvas and ClientRects noise together, audio real (the one combination left).
  cr: { exe: KERNEL, args: spoofOff('audio,gpu', [RECTS]) },
  cr2: { exe: KERNEL, args: seedB(spoofOff('audio,gpu', [RECTS])) }
}
// What the page itself reads, to see each noise is on: FingerprintJS's audio sum and a canvas hash.
const PROBE = `(async () => {
  const ctx = new OfflineAudioContext(1, 5000, 44100); const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = 10000
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -50; comp.knee.value = 40; comp.ratio.value = 12; comp.attack.value = 0; comp.release.value = 0.25
  osc.connect(comp); comp.connect(ctx.destination); osc.start(0)
  const buf = await ctx.startRendering(); const d = buf.getChannelData(0); let audio = 0; for (let i = 4500; i < 5000; i++) audio += Math.abs(d[i])
  const c = document.createElement('canvas'); c.width = 240; c.height = 60; const g = c.getContext('2d'); g.textBaseline = 'top'; g.font = '14px Arial'
  g.fillStyle = '#f60'; g.fillRect(100, 1, 62, 20); g.fillStyle = '#069'; g.fillText('Cwm fjordbank glyphs vext quiz', 2, 15)
  const bytes = new TextEncoder().encode(c.toDataURL()); const h = await crypto.subtle.digest('SHA-256', bytes)
  const r = document.body.getBoundingClientRect()
  return 'audio=' + audio + ' canvas=' + [...new Uint8Array(h)].slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('') + ' rect=' + r.width
})()`
const out = resolve(process.argv[2])
const say = (s) => { console.log(s); appendFileSync(out, s + '\n') }

async function run(name) {
  const group = GROUPS[name]
  const dir = await mkdtemp(join(tmpdir(), 'nc-'))
  if (group.exe === KERNEL) {
    // Widevine as the launcher gives it: the module of this machine's Google Chrome, in the profile.
    const ver = readdirSync(dirname(CHROME)).find((d) => /^\d+\./.test(d) && readdirSync(join(dirname(CHROME), d)).includes('WidevineCdm'))
    const from = join(dirname(CHROME), ver, 'WidevineCdm')
    await cp(from, join(dir, 'WidevineCdm', JSON.parse(await readFile(join(from, 'manifest.json'), 'utf8')).version), { recursive: true })
  }
  const child = spawn(group.exe, [`--user-data-dir=${dir}`, '--remote-debugging-port=0', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', ...group.args, 'about:blank'], { stdio: 'ignore' })
  let ws
  try {
    let port
    for (let i = 0; i < 40 && !port; i++) { await wait(500); port = (await readFile(join(dir, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0].trim() }
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page')
    ws = new WebSocket(page.webSocketDebuggerUrl)
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
    let id = 0; const open = new Map()
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (open.has(d.id)) { open.get(d.id)(d.result); open.delete(d.id) } }
    const send = (method, params = {}) => new Promise((r) => { open.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
    await send('Page.navigate', { url: 'https://demo.fingerprint.com/playground' })
    let text = ''
    for (let i = 0; i < 24; i++) {
      await wait(1500)
      text = (await send('Runtime.evaluate', { expression: 'document.body ? document.body.innerText : ""', returnByValue: true }))?.result?.value ?? ''
      if (/tampering_ml_score/.test(text)) { await wait(1000); break }
    }
    const get = (k) => text.match(new RegExp(`"?${k}"?\\s*:\\s*"?([\\w.-]+)"?`))?.[1] ?? '-'
    const probe = (await send('Runtime.evaluate', { expression: PROBE, awaitPromise: true, returnByValue: true }))?.result?.value
    say(`${name.padEnd(7)} ml=${get('tampering_ml_score')} tampering=${get('tampering')} antidetect=${get('anti_detect_browser')} confidence=${get('tampering_confidence')} anomaly=${get('anomaly_score')} bot=${get('bot')} os_mismatch=${get('os_mismatch')} ${probe}${/tampering_ml_score/.test(text) ? '' : ' NO RESULT'}`)
    await Promise.race([send('Browser.close'), wait(2000)])
  } catch (e) { say(`${name} failed ${String(e?.message ?? e)}`) } finally {
    ws?.close(); await wait(1200); if (child.exitCode === null) child.kill()
    for (let i = 0; i < 6; i++) { try { await rm(dir, { recursive: true, force: true }); break } catch { await wait(700) } }
  }
}
const queue = process.argv[3].split(',')
for (const name of queue) { await run(name); await wait(Number(process.env.PAUSE) || 0) }
say('DONE'); process.exit(0)
