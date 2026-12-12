// 포켓챗: 외부 API 없이 폰 브라우저 안에서 GGUF 모델을 돌리는 개인 챗봇
import { Wllama, WllamaAbortError } from './wllama-4.0.0.js';

const $ = (s) => document.querySelector(s);
const APP_VERSION = '1.8';
const STORE_KEY = 'pocketchat.v1';
const LOCAL_HOST = 'https://local.pocketchat/'; // 폰에서 불러온 파일에 붙이는 가짜 주소 (네트워크로 안 나감)

// ---------- 모델 목록 ----------
const HF = 'https://huggingface.co/';
const MODELS = [
  {
    id: 'qwen25-05b', name: 'Qwen2.5 0.5B', size: '약 400MB',
    note: '제일 가볍고 빨라. 오래된 폰이나 빨리 써보고 싶을 때.',
    url: HF + 'Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf',
  },
  {
    id: 'qwen25-15b', name: 'Qwen2.5 1.5B', size: '약 1.1GB', rec: true,
    note: '한국어도 꽤 되고 속도랑 품질이 균형 잡힌 기본 추천.',
    url: HF + 'Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf',
  },
  {
    id: 'exaone4-12b', name: 'EXAONE 4.0 1.2B', size: '약 0.8GB',
    note: 'LG가 만든 한국어 특화 모델. 비상업적 개인 사용만 허용돼.',
    url: HF + 'LGAI-EXAONE/EXAONE-4.0-1.2B-GGUF/resolve/main/EXAONE-4.0-1.2B-Q4_K_M.gguf',
  },
  {
    id: 'exaone35-24b', name: 'EXAONE 3.5 2.4B', size: '약 1.6GB', big: true,
    note: 'LG 한국어 특화 모델의 중간 크기. 1.2B보다 똑똑하고 4B보다 가벼워. 비상업적 개인 사용만 허용돼.',
    url: HF + 'LGAI-EXAONE/EXAONE-3.5-2.4B-Instruct-GGUF/resolve/main/EXAONE-3.5-2.4B-Instruct-Q4_K_M.gguf',
  },
  {
    id: 'gemma3-1b', name: 'Gemma 3 1B', size: '약 0.8GB',
    note: '구글 모델. 짧은 대화에 무난해.',
    url: HF + 'unsloth/gemma-3-1b-it-GGUF/resolve/main/gemma-3-1b-it-Q4_K_M.gguf',
  },
  {
    id: 'qwen3-17b', name: 'Qwen3 1.7B', size: '약 1.1GB',
    note: '조금 더 똑똑하지만 느려. RAM 8GB 이상 폰 추천.',
    url: HF + 'unsloth/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf',
  },
  {
    id: 'qwen25-3b', name: 'Qwen2.5 3B', size: '약 2.0GB', big: true,
    note: '1.5B보다 확실히 자연스러워. 컴퓨터나 RAM 8GB 이상 폰용.',
    url: HF + 'Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf',
  },
  {
    id: 'qwen3-4b-2507', name: 'Qwen3 4B (2507)', size: '약 2.5GB', big: true, recBig: true,
    note: '이 목록에서 제일 똑똑해. 지시도 잘 따르고 한국어도 자연스러운 편. 컴퓨터용.',
    url: HF + 'unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
  },
  {
    id: 'gemma3-4b', name: 'Gemma 3 4B', size: '약 2.5GB', big: true,
    note: '구글 모델. 대화가 부드럽고 말투 흉내를 잘 내. 컴퓨터용.',
    url: HF + 'unsloth/gemma-3-4b-it-GGUF/resolve/main/gemma-3-4b-it-Q4_K_M.gguf',
  },
];

// 모델마다 제작사 권장 생성 설정 (온도는 사용자 설정을 씀)
function samplingFor(url) {
  const u = url.toLowerCase();
  if (u.includes('qwen3')) return { top_p: 0.8, top_k: 20, min_p: 0, presence_penalty: 1.0 };
  if (u.includes('qwen2.5')) return { top_p: 0.8, top_k: 20, min_p: 0.05, repeat_penalty: 1.05 };
  if (u.includes('gemma')) return { top_p: 0.95, top_k: 64, min_p: 0.01, repeat_penalty: 1.0 };
  if (u.includes('exaone')) return { top_p: 0.95, top_k: 50, min_p: 0.05, repeat_penalty: 1.05 };
  return { top_p: 0.9, top_k: 40, min_p: 0.05, repeat_penalty: 1.1 };
}

// 작은 모델은 규칙 글보다 "이미 주고받은 대화"의 말투를 훨씬 잘 따라 해서,
// examples를 실제 대화처럼 앞에 깔아 줌 (화면엔 안 보임)
const OFFLINE_RULE = '너는 인터넷에 연결돼 있지 않아서 날씨, 뉴스, 요즘 유행, 가게 정보 같은 실시간 정보는 몰라. 그런 걸 물으면 모른다고 말해.';
const PERSONAS = [
  {
    label: '반말 친구', name: '포키',
    prompt: '너는 사용자의 친한 친구야. 항상 한국어 반말로만 말해. 존댓말(~요, ~습니다, ~세요)은 절대 쓰지 마. 영어 단어를 섞지 말고 한국어로만 말해. 답은 2~4문장으로 짧고 자연스럽게 하고, 모르는 건 모른다고 솔직하게 말해. ' + OFFLINE_RULE,
    examples: [
      ['너 뭐 할 줄 알아?', '나? 궁금한 거 대답해 주고, 글 다듬어 주고, 심심하면 같이 수다 떨 수 있어. 뭐 해볼래?'],
      ['오늘 너무 피곤하다', '아 고생했네… 오늘은 일찍 씻고 푹 자. 내일 일은 내일 생각하자!'],
      ['내일 날씨 어때?', '아 그건 내가 몰라. 난 인터넷이 안 돼서 날씨는 못 봐. 날씨 앱 한번 확인해 봐!'],
    ],
  },
  {
    label: '존댓말 비서', name: '비서',
    prompt: '당신은 친절하고 꼼꼼한 개인 비서입니다. 항상 한국어 존댓말로 간결하고 정확하게 답하세요. 영어 단어를 섞지 말고 한국어로만 답하세요. 확실하지 않은 내용은 추측이라고 밝히세요. 당신은 인터넷에 연결돼 있지 않아서 날씨, 뉴스 같은 실시간 정보는 모릅니다. 그런 질문에는 모른다고 답하세요.',
    examples: [
      ['내일 일정 정리 좀 도와줘', '네, 도와드릴게요. 내일 해야 할 일을 알려주시면 시간 순서대로 정리해 드리겠습니다.'],
      ['오늘 뉴스 알려줘', '죄송하지만 저는 인터넷에 연결되어 있지 않아서 최신 뉴스는 알 수 없습니다. 뉴스 앱을 확인해 주세요.'],
    ],
  },
  {
    label: '영어 선생님', name: 'Teacher',
    prompt: 'You are a friendly English tutor for a Korean learner. Reply in simple English, then add a short Korean explanation. Gently correct the user\'s English mistakes. You are offline, so you do not know news, weather or other real-time information.',
    examples: [
      ['I go to school yesterday.', 'Nice try! It should be "I went to school yesterday." 😊\n(어제 일이니까 go의 과거형 went를 써야 해요.)'],
    ],
  },
];
const examplesFor = (prompt) => PERSONAS.find((p) => p.prompt === prompt)?.examples || [];

const DEFAULTS = {
  name: PERSONAS[0].name, prompt: PERSONAS[0].prompt,
  temp: 0.7, maxTokens: 512, nCtx: 2048, modelUrl: '', modelName: '',
};

// ---------- 저장 ----------
let state = load();
function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch {}
  s = s && typeof s === 'object' ? s : {};
  const st = { ...DEFAULTS, ...(s.settings || {}) };
  // 예전 버전의 기본 성격 문구를 그대로 쓰던 사람은 새 문구로 자동 교체
  const OLD = {
    '너는 사용자의 친한 친구야. 항상 한국어 반말로 편하게 대화해. 답은 짧고 자연스럽게 하고, 모르는 건 모른다고 솔직하게 말해.': PERSONAS[0].prompt,
    '당신은 친절하고 꼼꼼한 개인 비서입니다. 항상 한국어 존댓말로 간결하고 정확하게 답하세요. 확실하지 않은 내용은 추측이라고 밝히세요.': PERSONAS[1].prompt,
    '너는 사용자의 친한 친구야. 항상 한국어 반말로 편하게 대화해. 존댓말(~요, ~습니다)은 절대 쓰지 마. 답은 짧고 자연스럽게 하고, 모르는 건 모른다고 솔직하게 말해.\n\n말투 예시:\n사용자: 너 뭐 할 줄 알아?\n너: 나? 궁금한 거 대답해 주고, 글 다듬어 주고, 심심하면 같이 수다 떨 수 있어. 뭐 해볼래?\n사용자: 오늘 너무 피곤하다\n너: 아 고생했네… 오늘은 일찍 씻고 푹 자. 내일 일은 내일 생각하자!': PERSONAS[0].prompt,
    '당신은 친절하고 꼼꼼한 개인 비서입니다. 항상 한국어 존댓말로 간결하고 정확하게 답하세요. 확실하지 않은 내용은 추측이라고 밝히세요.\n\n말투 예시:\n사용자: 내일 일정 정리 좀 도와줘\n비서: 네, 도와드릴게요. 내일 해야 할 일을 알려주시면 시간 순서대로 정리해 드리겠습니다.': PERSONAS[1].prompt,
  };
  if (OLD[st.prompt]) st.prompt = OLD[st.prompt];
  return {
    settings: st,
    convs: Array.isArray(s.convs) ? s.convs : [],
    cur: s.cur || null,
  };
}
let saveTimer = 0;
function save(now) {
  clearTimeout(saveTimer);
  const run = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch { toast('저장 공간이 부족해서 대화를 저장하지 못했어'); }
  };
  if (now) run(); else saveTimer = setTimeout(run, 300);
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const curConv = () => state.convs.find((c) => c.id === state.cur);

// ---------- UI 유틸 ----------
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtBytes = (n) => n >= 1e9 ? (n / 1e9).toFixed(2) + 'GB' : (n / 1e6).toFixed(0) + 'MB';
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3200);
}
function ask(msg, yes = '확인') {
  return new Promise((res) => {
    $('#dlgMsg').textContent = msg; $('#dlgYes').textContent = yes; $('#dlg').hidden = false;
    const done = (v) => { $('#dlg').hidden = true; $('#dlgYes').onclick = $('#dlgNo').onclick = null; res(v); };
    $('#dlgYes').onclick = () => done(true);
    $('#dlgNo').onclick = () => done(false);
  });
}
function show(view) {
  for (const id of ['setup', 'loading', 'chat']) $('#' + id).hidden = id !== view;
  $('#composer').hidden = view !== 'chat';
}
function openSheet(el) { closeSheets(); el.hidden = false; $('#scrim').hidden = false; }
function closeSheets() { for (const el of document.querySelectorAll('.drawer')) el.hidden = true; $('#scrim').hidden = true; }

// 간단한 마크다운 (코드블록, 인라인 코드, 굵게, 목록, 줄바꿈). 항상 먼저 escape.
function md(src) {
  const parts = String(src).split(/```/);
  return parts.map((p, i) => {
    if (i % 2) {
      const body = p.replace(/^[\w+-]*\n/, '');
      return '<pre><code>' + esc(body.replace(/\n$/, '')) + '</code></pre>';
    }
    let h = esc(p);
    h = h.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    h = h.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
    h = h.replace(/^(\s*)[-*] (.+)$/gm, '$1• $2');
    return h.replace(/\n/g, '<br>');
  }).join('');
}
// 생각 과정(<think>) 태그가 섞여 나오는 모델 대비
const stripThink = (t) => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/^\s+/, '');

// ---------- 엔진 ----------
const ASSETS = { default: new URL('./wllama-4.0.0.wasm', import.meta.url).href };
// 엔진 로그를 최근 300줄까지 모아 둠: 모델 불러오기가 실패하면 원인을 화면에 보여주려고
const logBuf = [];
const keepLog = (lvl, args) => {
  const line = args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(' ');
  logBuf.push(lvl + ' ' + line.slice(0, 400));
  if (logBuf.length > 300) logBuf.splice(0, logBuf.length - 300);
};
const engineLog = {
  debug: (...a) => keepLog('D', a),
  log: (...a) => keepLog('I', a),
  warn: (...a) => { keepLog('W', a); console.warn(...a); },
  error: (...a) => { keepLog('E', a); console.error(...a); },
};
let bitness = '';
try { navigator.userAgentData?.getHighEntropyValues(['bitness', 'model']).then((v) => { bitness = (v.bitness || '') + (v.model ? ' · 기기 ' + v.model : ''); }).catch(() => {}); } catch {}
function envSummary() {
  return [
    'UA: ' + navigator.userAgent,
    `격리(멀티스레드): ${window.crossOriginIsolated} · 코어 ${navigator.hardwareConcurrency || '?'} · RAM ${navigator.deviceMemory ? navigator.deviceMemory + 'GB+' : '?'}`,
    `WebGPU: ${!!navigator.gpu} · JSPI: ${typeof WebAssembly.Suspending === 'function'}`,
    `JS 메모리 한도: ${performance.memory ? fmtBytes(performance.memory.jsHeapSizeLimit) : '?'} · 비트: ${bitness || '?'}`,
  ].join('\n');
}
function newEngine() {
  const w = new Wllama(ASSETS, { allowOffline: true, suppressNativeLog: false, logger: engineLog, parallelDownloads: 2 });
  // 구형 브라우저용 예비 엔진(compat)은 필요할 때만 CDN에서 받음 (최신 안드로이드 크롬은 안 씀)
  return w;
}
let wllama = newEngine();
// 이 폰에서 어떤 방식이 됐는지 기억 (대화 백업과는 별개)
const PREFS_KEY = 'pocketchat.device.v1';
let prefs = {};
try { prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; } catch {}
const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {} };
if (!prefs.m18) {
  for (const [u, ids] of Object.entries(prefs.avoid || {})) if (ids.includes('gpu') && prefs.modelMode?.[u] === 'cpu') delete prefs.modelMode[u];
  prefs.m18 = true; savePrefs();
}
let loaded = null; // { url, name, nCtx, gpu }
let busy = false;
let genAbort = null;
let loadAbort = null;
const tokCache = new Map();

async function cachedModels() {
  try { return await wllama.modelManager.getModels(); } catch { return []; }
}
const modelLabel = (url) => {
  const m = MODELS.find((x) => x.url === url);
  if (m) return m.name;
  try { return decodeURIComponent(url.split('/').pop()).replace(/\.gguf$/i, ''); } catch { return url; }
};

async function withWakeLock(fn) {
  let lock = null;
  try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  try { return await fn(); } finally { try { await lock?.release(); } catch {} }
}

async function loadModel(url, attempt = 0, planIds = null) {
  if (busy) return;
  // 이 화면에서 이미 한 번 실패했으면 메모리가 지저분해: 새로고침부터
  if (dirty && attempt === 0) { retryAfterReload(url, 0, true); return; }
  busy = true;
  show('loading');
  $('#diag').hidden = true;
  $('#loadTitle').textContent = modelLabel(url) + ' 준비 중…';
  $('#loadDetail').textContent = '';
  setBar(0);
  loadAbort = new AbortController();
  $('#btnCancelLoad').hidden = false;
  let replaced = false; // 기존 모델을 내렸는지 (그 전에 실패하면 기존 모델 유지)
  try {
    await withWakeLock(async () => {
      let model = (await cachedModels()).find((m) => m.url === url);
      if (!model) {
        if (url.startsWith(LOCAL_HOST)) throw new Error('저장해 둔 파일이 사라졌어. 다시 불러와 줘.');
        if (!navigator.onLine) throw new Error('처음 받을 때는 인터넷이 필요해.');
        $('#loadTitle').textContent = modelLabel(url) + ' 받는 중…';
        const t0 = performance.now();
        model = await wllama.modelManager.downloadModel(url, {
          signal: loadAbort.signal,
          progressCallback: ({ loaded: l, total }) => {
            setBar(total ? l / total : 0);
            const sec = (performance.now() - t0) / 1000;
            const speed = l / Math.max(sec, 0.5);
            const left = total && speed ? Math.max(0, (total - l) / speed) : 0;
            $('#loadDetail').textContent = `${fmtBytes(l)} / ${total ? fmtBytes(total) : '?'} · ${fmtBytes(speed)}/s` + (left > 5 ? ` · 약 ${Math.ceil(left / 60)}분 남음` : '');
          },
        });
        try { await navigator.storage?.persist?.(); } catch {}
      }
      $('#btnCancelLoad').hidden = true;
      $('#loadTitle').textContent = '메모리에 올리는 중…';
      $('#loadDetail').textContent = '처음엔 몇 초에서 몇십 초 걸려';
      setBar(1, true);
      replaced = true;
      loaded = null;
      await unload();
      // 폰마다 되는 조합이 달라서 차례로 시도. 실패하면 메모리를 깨끗이 비우려고 화면을 새로고침한 뒤 다음 방식으로.
      // (실패한 시도가 남긴 메모리 조각 때문에 다음 시도가 작은 메모리도 못 잡는 일이 있어서)
      const want = state.settings.nCtx;
      const tries = planTries(url, want, planIds);
      const t = tries[Math.min(attempt, tries.length - 1)];
      if (attempt === 0) logBuf.length = 0;
      if (attempt > 0) $('#loadDetail').textContent = `${t.label}로 다시 해보는 중 (${attempt + 1}/${tries.length})`;
      keepLog('A', [`--- 시도 ${attempt + 1}/${tries.length}: ${t.label} (${t.id}), n_ctx ${t.n_ctx}`]);
      let ok = null;
      try {
        // (테스트용) localStorage 'pocketchat.debugFail'에 적힌 방식은 일부러 실패시킴
        if ((localStorage.getItem('pocketchat.debugFail') || '').split(',').includes(t.id)) throw new Error('debug fail ' + t.id);
        await wllama.loadModel(model, { reasoning: false, ctx_shift: true, n_parallel: 1, ...t.p, n_ctx: t.n_ctx });
        ok = t;
      } catch (e) {
        keepLog('A', [`시도 ${attempt + 1} 실패: ${e?.message || e}`]);
        if (t.id === 'gpu') { prefs.gpuBad = true; savePrefs(); } // GPU가 한 번 죽으면 이 폰에선 다음부터 건너뜀
        dirty = true;
        if (attempt + 1 < tries.length) {
          // 다음 방식은 새로고침한 깨끗한 화면에서
          retryAfterReload(url, attempt + 1, false, tries.map((x) => x.id));
          throw Object.assign(new Error('retrying'), { retrying: true });
        }
        throw Object.assign(new Error((e?.message || '알 수 없는 오류') + ' (모든 방식 실패)'), { diag: true });
      }
      prefs.modelMode = { ...(prefs.modelMode || {}), [url]: ok.id }; savePrefs();
      const gpu = ok.gpu, nCtx = ok.n_ctx;
      if (nCtx < want) { state.settings.nCtx = nCtx; toast(`메모리가 부족해서 기억하는 대화 길이를 ${nCtx}로 줄였어`); }
      loaded = { url, name: modelLabel(url), nCtx, gpu, mode: ok.label, modeId: ok.id };
      tokCache.clear();
      state.settings.modelUrl = url;
      state.settings.modelName = loaded.name;
      save(true);
    });
    busy = false;
    enterChat();
  } catch (e) {
    if (e?.retrying) return; // 곧 새로고침됨
    busy = false;
    const aborted = e?.name === 'AbortError' || loadAbort?.signal.aborted;
    if (!aborted) console.error(e);
    if (replaced) { await unload(true); loaded = null; }
    toast(aborted ? '받기를 멈췄어. 다시 누르면 이어서 받아.' : '모델을 못 불러왔어: ' + (e?.message || e));
    await renderSetup();
    if (!aborted) showDiag(modelLabel(url), e);
    show('setup');
  } finally {
    loadAbort = null;
    updateChip();
  }
  if (pendingReload && loaded && !genAbort) { pendingReload = false; if (loaded.nCtx !== state.settings.nCtx) loadModel(loaded.url); }
}
let pendingReload = false;

// ---------- 불러오기 방식 계획 + 새로고침 사이 이어가기 ----------
const ATTEMPT_KEY = 'pocketchat.attempt';
let dirty = false; // 이 화면에서 불러오기가 실패한 적 있는지
function lowMemDevice() {
  const heap = performance.memory?.jsHeapSizeLimit;
  return (navigator.deviceMemory && navigator.deviceMemory <= 4) || (heap && heap < 3e9);
}
function planTries(url, want, ids) {
  const split = window.crossOriginIsolated && typeof WebAssembly.Suspending === 'function';
  const lite = Math.min(want, 1024);
  const cores = navigator.hardwareConcurrency || 4;
  const T = {
    gpu: { id: 'gpu', label: 'GPU', gpu: true, n_ctx: want, p: {}, on: !!navigator.gpu && !prefs.gpuBad },
    gpuhalf: { id: 'gpuhalf', label: 'GPU 반반', gpu: true, n_ctx: want, p: { n_gpu_layers: 16 }, on: !!navigator.gpu },
    cpu: { id: 'cpu', label: 'CPU', gpu: false, n_ctx: want, p: { n_gpu_layers: 0 }, on: true },
    lite: { id: 'lite', label: 'CPU 절약 모드', gpu: false, n_ctx: lite, p: { n_gpu_layers: 0, n_batch: 256, n_ubatch: 256, n_threads: Math.min(4, cores) }, on: true },
    st: { id: 'st', label: 'CPU 한 줄 모드', gpu: false, n_ctx: lite, p: { n_gpu_layers: 0, n_batch: 128, n_ubatch: 128, n_threads: 1 }, on: true },
    split2: { id: 'split2', label: 'CPU 나눠 싣기', gpu: false, n_ctx: lite, p: { n_gpu_layers: 0, rpc_workers: 2, n_batch: 256, n_ubatch: 256, n_threads: Math.min(4, cores) }, on: split },
  };
  // 새로고침 전에 정한 순서가 있으면 그대로 (중간에 GPU를 빼도 순서가 안 밀리게)
  if (ids?.length) return ids.map((k) => T[k]).filter(Boolean);
  // 메모리 적은 폰은 가벼운 방식부터, 넉넉한 폰은 빠른 방식부터
  const order = lowMemDevice() ? ['lite', 'st', 'split2', 'gpuhalf', 'gpu'] : ['gpu', 'gpuhalf', 'cpu', 'lite', 'split2', 'st'];
  let list = order.map((k) => T[k]).filter((t) => t.on);
  // 답하다가 엔진이 멈췄던 방식은 이 모델에선 빼기 (다 빠지면 그냥 전부)
  const avoid = prefs.avoid?.[url] || [];
  if (list.some((t) => !avoid.includes(t.id))) list = list.filter((t) => !avoid.includes(t.id));
  const prev = prefs.modelMode?.[url];
  if (prev && list.some((t) => t.id === prev)) list = [...list.filter((t) => t.id === prev), ...list.filter((t) => t.id !== prev)];
  return list;
}
function retryAfterReload(url, next, fresh, plan) {
  const keep = fresh ? [] : logBuf.filter((l) => !l.startsWith('D ') && !/client connection/i.test(l)).slice(-80);
  try { sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify({ url, next, plan: plan || null, ts: Date.now(), log: keep })); } catch {}
  $('#loadDetail').textContent = '메모리를 비우려고 화면을 새로고침할게…';
  setTimeout(() => location.reload(), 300);
}
function takePendingAttempt() {
  let a = null;
  try { a = JSON.parse(sessionStorage.getItem(ATTEMPT_KEY) || 'null'); sessionStorage.removeItem(ATTEMPT_KEY); } catch {}
  if (!a || !a.url || Date.now() - a.ts > 120000) return null;
  return a;
}
// 설정의 컨텍스트 크기가 지금 불러온 모델과 다르면 다시 불러옴 (답하는 중이면 끝난 뒤에)
function applyCtx() {
  if (!loaded || loaded.nCtx === state.settings.nCtx) return;
  if (genAbort || busy) { pendingReload = true; return; }
  loadModel(loaded.url);
}
function showDiag(name, err) {
  const tail = logBuf.filter((l) => !l.startsWith('D ') && !/client connection/i.test(l)).slice(-80);
  $('#diagText').textContent = [`모델: ${name}`, `오류: ${err?.message || err}`, envSummary(), '', ...tail].join('\n');
  $('#diag').hidden = false;
}
async function unload(fresh) {
  try { if (wllama.isModelLoaded()) await wllama.exit(); } catch {}
  if (fresh || !wllama.isModelLoaded()) wllama = newEngine();
}
function setBar(f, indet) {
  const b = $('#loadBar');
  b.style.width = Math.round(Math.min(1, f) * 100) + '%';
  b.parentElement.classList.toggle('indet', !!indet);
}

async function importLocalFile(file) {
  if (!file) return;
  if (!/\.gguf$/i.test(file.name)) { toast('.gguf 파일만 쓸 수 있어'); return; }
  if (busy || genAbort) return;
  if (/-\d{5}-of-\d{5}\.gguf$/i.test(file.name)) { toast('여러 조각으로 나뉜 모델 파일은 아직 못 써. 하나로 된 .gguf를 골라줘.'); return; }
  const url = LOCAL_HOST + encodeURIComponent(file.name.replace(/[^\w.\-가-힣]/g, '_'));
  busy = true;
  show('loading');
  $('#loadTitle').textContent = '파일을 앱 저장소로 복사 중…';
  $('#btnCancelLoad').hidden = true;
  setBar(0);
  const cm = wllama.modelManager.cacheManager;
  let name = '';
  try {
    if (loaded?.url === url) { await unload(true); loaded = null; updateChip(); }
    let done = 0;
    const counter = new TransformStream({
      transform(chunk, ctl) {
        done += chunk.byteLength; setBar(done / file.size);
        $('#loadDetail').textContent = `${fmtBytes(done)} / ${fmtBytes(file.size)}`;
        ctl.enqueue(chunk);
      },
    });
    name = await cm.getNameFromURL(url);
    await cm.write(name, file.stream().pipeThrough(counter), { etag: 'local-' + file.size + '-' + file.lastModified, originalSize: file.size, originalURL: url });
    try { await navigator.storage?.persist?.(); } catch {}
  } catch (e) {
    console.error(e);
    if (name) { try { await cm.delete(name); } catch {} } // 반쯤 복사된 파일 정리
    busy = false;
    toast('파일 복사 실패: ' + (e?.message || e));
    await renderSetup(); show('setup');
    return;
  }
  busy = false;
  await loadModel(url);
}

// ---------- 모델 선택 화면 ----------
async function renderSetup() {
  const cached = await cachedModels();
  const has = new Map(cached.map((m) => [m.url, m]));
  const extra = cached.filter((m) => !MODELS.some((x) => x.url === m.url))
    .map((m) => ({ id: m.url, name: modelLabel(m.url), size: fmtBytes(m.size), note: m.url.startsWith(LOCAL_HOST) ? '폰에서 불러온 파일' : '직접 넣은 주소', url: m.url }));
  const list = [...MODELS, ...extra];
  $('#btnBack').hidden = !loaded;
  // RAM 4GB 이하 폰은 0.5B를 추천 (1.5B는 메모리에 겨우 들어가거나 못 들어감)
  const lowRam = navigator.deviceMemory && navigator.deviceMemory <= 4;
  const desktop = !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const isRec = (m) => (lowRam ? m.id === 'qwen25-05b' : desktop ? !!m.recBig : !!m.rec);
  $('#modelList').innerHTML = list.map((m, i) => {
    const c = has.get(m.url);
    const on = loaded?.url === m.url;
    return `<div class="card${isRec(m) ? ' rec' : ''}${on ? ' on' : ''}">
      <div class="card-h"><b>${esc(m.name)}</b><span>${c ? '받아둠 · ' + esc(fmtBytes(c.size)) : esc(m.size)}</span></div>
      <p>${isRec(m) ? '<em>추천</em> ' : ''}${esc(m.note)}${lowRam && (m.id === 'qwen25-15b' || m.big) ? ' 메모리 4GB 폰에선 안 열릴 가능성이 높아.' : ''}</p>
      <div class="row">
        <button class="btn" data-use="${i}">${on ? '사용 중' : c ? '이걸로 대화' : '받기'}</button>
        ${c && !on ? `<button class="btn ghost" data-del="${i}">지우기</button>` : ''}
      </div></div>`;
  }).join('');
  $('#modelList').onclick = async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const m = list[+(b.dataset.use ?? b.dataset.del)]; if (!m) return;
    if (b.dataset.use != null) {
      if (loaded?.url === m.url) { enterChat(); return; }
      if (!has.get(m.url) && !(await ask(`${m.name} (${m.size})을 받을까? 와이파이에서 받는 걸 추천해.`, '받기'))) return;
      loadModel(m.url);
    } else if (await ask(`${m.name} 모델 파일을 폰에서 지울까?`, '지우기')) {
      try { await has.get(m.url).remove(); toast('지웠어'); } catch (e) { toast('지우기 실패: ' + e.message); }
      renderSetup();
    }
  };
  try {
    const est = await navigator.storage?.estimate?.();
    if (est) $('#storageInfo').textContent = `앱 저장소 사용량 ${fmtBytes(est.usage || 0)} / 사용 가능 약 ${fmtBytes(est.quota || 0)}`;
  } catch {}
}

// ---------- 대화 ----------
function ensureConv() {
  let c = curConv();
  if (!c) {
    c = { id: uid(), title: '새 대화', msgs: [], updated: Date.now() };
    state.convs.unshift(c); state.cur = c.id; save();
  }
  return c;
}
function newConv() {
  if (genAbort) { toast('답하는 중엔 못 바꿔. 먼저 멈춰줘.'); return; }
  const c = curConv();
  if (c && !c.msgs.length) { closeSheets(); return; }
  state.cur = null; ensureConv(); renderMsgs(); closeSheets(); $('#input').focus();
}
function enterChat() {
  ensureConv(); show('chat'); renderMsgs(); updateChip();
}
function updateChip() {
  $('#botName').textContent = state.settings.name || '포켓챗';
  $('#modelChip').textContent = loaded ? loaded.name + ' · ' + (loaded.mode || (loaded.gpu ? 'GPU' : 'CPU')) : '모델 없음';
  $('#curModel').textContent = loaded ? `${loaded.name} · 컨텍스트 ${loaded.nCtx} · ${loaded.gpu ? 'WebGPU' : 'CPU'}` : '불러온 모델 없음';
}

function msgHTML(m, i, last) {
  const body = m.role === 'assistant' ? md(stripThink(m.content)) || '<span class="dots"><i></i><i></i><i></i></span>' : esc(m.content).replace(/\n/g, '<br>');
  const tools = m.role === 'assistant' && !m.pending
    ? `<div class="tools"><button data-copy="${i}">복사</button>${last ? `<button data-regen="${i}">다시 답하기</button>` : ''}${m.stat ? `<span>${esc(m.stat)}</span>` : ''}${m.diag ? `<button data-diag="${i}">문제 정보 복사</button>` : ''}</div>` : '';
  return `<div class="msg ${m.role}${m.err ? ' err' : ''}"><div class="bub">${body}</div>${tools}</div>`;
}
function renderMsgs() {
  const c = curConv();
  const box = $('#msgs');
  if (!c || !c.msgs.length) {
    box.innerHTML = `<div class="empty"><b>${esc(state.settings.name || '포켓챗')}</b><p>뭐든 물어봐. 이 대화는 폰 밖으로 안 나가.</p>
      <div class="sugs">${['오늘 저녁 메뉴 추천해줘', '이메일 정중하게 다듬어줘', '심심한데 퀴즈 내줘'].map((s) => `<button data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`;
    return;
  }
  const lastA = c.msgs.length - 1;
  box.innerHTML = c.msgs.map((m, i) => msgHTML(m, i, i === lastA)).join('');
  scrollDown(true);
}
function scrollDown(force) {
  const m = $('#main');
  const near = m.scrollHeight - m.scrollTop - m.clientHeight < 160;
  if (force || near) m.scrollTop = m.scrollHeight;
}

// 컨텍스트에 맞게 앞 대화를 잘라냄
async function countTokens(text) {
  const key = loaded.url + '\u0000' + text;
  if (tokCache.has(key)) return tokCache.get(key);
  let n;
  try { n = (await wllama.tokenize(text)).length; } catch { n = Math.ceil(text.length / 1.5); }
  tokCache.set(key, n);
  return n;
}
// 실패/빈 답은 빼고, 같은 역할이 연달아 오면 하나로 합침 (Gemma처럼 user/assistant 번갈아야 하는 템플릿 대비)
function cleanHistory(msgs) {
  const out = [];
  for (const m of msgs) {
    if (m.err || m.empty || m.pending || !m.content) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === m.role) prev.content += '\n\n' + m.content;
    else out.push({ role: m.role, content: m.content });
  }
  return out;
}
const maxReply = () => Math.min(state.settings.maxTokens, Math.floor(loaded.nCtx / 2));
async function buildMessages(msgs) {
  const sys = (state.settings.prompt || '').trim();
  const budget = loaded.nCtx - maxReply() - 48;
  let used = sys ? (await countTokens(sys)) + 8 : 0;
  // 말투 예시 대화 (자리가 모자라면 생략)
  let ex = examplesFor(state.settings.prompt).flatMap(([u, a]) => [{ role: 'user', content: u }, { role: 'assistant', content: a }]);
  let exN = 0;
  for (const m of ex) exN += (await countTokens(m.content)) + 8;
  if (used + exN > budget / 2) ex = []; else used += exN;
  const keep = [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    const n = (await countTokens(m.content)) + 8;
    if (used + n > budget) {
      if (!keep.length) throw Object.assign(new Error('메시지가 너무 길어서 한 번에 못 읽어. 나눠서 보내거나 설정에서 컨텍스트를 늘려줘.'), { tooLong: true });
      break;
    }
    used += n; keep.unshift(m);
  }
  while (keep.length && keep[0].role !== 'user') keep.shift();
  return { messages: [...(sys ? [{ role: 'system', content: sys }] : []), ...ex, ...keep], dropped: msgs.length - keep.length };
}

async function send(text) {
  text = text.trim();
  if (!text || genAbort) return;
  if (!loaded) { toast('먼저 모델을 골라줘'); await renderSetup(); show('setup'); return; }
  const c = ensureConv();
  c.msgs.push({ role: 'user', content: text, t: Date.now() });
  if (c.title === '새 대화') c.title = text.slice(0, 30);
  $('#input').value = ''; autoGrow();
  await generate(c);
}
async function generate(c) {
  const history = cleanHistory(c.msgs);
  const a = { role: 'assistant', content: '', t: Date.now(), pending: true };
  c.msgs.push(a); c.updated = Date.now(); save();
  renderMsgs();
  const bub = () => $('#msgs').lastElementChild?.querySelector('.bub');
  setSending(true);
  genAbort = new AbortController();
  let timings = null;
  let crashed = null;
  let raf = 0;
  const paint = () => { raf = 0; const b = bub(); if (b) b.innerHTML = md(stripThink(a.content)) || '<span class="dots"><i></i><i></i><i></i></span>'; scrollDown(); };
  try {
    await withWakeLock(async () => {
      const { messages, dropped } = await buildMessages(history);
      if (dropped > 0 && !c.trimNote) { c.trimNote = true; toast('대화가 길어서 오래된 부분은 잊고 답해'); }
      // (테스트용) localStorage 'pocketchat.debugCrash'가 있으면 엔진이 멈춘 척
      if (localStorage.getItem('pocketchat.debugCrash')) { localStorage.removeItem('pocketchat.debugCrash'); throw new Error('wllama has crashed, please reload the module'); }
      const it = await wllama.createChatCompletion({
        messages, stream: true, abortSignal: genAbort.signal,
        temperature: state.settings.temp, max_tokens: maxReply(),
        ...samplingFor(loaded.url),
        cache_prompt: true, chat_template_kwargs: { enable_thinking: false },
      });
      for await (const ch of it) {
        const d = ch.choices?.[0]?.delta?.content;
        if (d) { a.content += d; if (!raf) raf = requestAnimationFrame(paint); }
        if (ch.timings) timings = ch.timings;
      }
    });
  } catch (e) {
    if (!(e instanceof WllamaAbortError || e?.name === 'AbortError' || genAbort?.signal.aborted)) {
      console.error(e);
      const msg = String(e?.message || e);
      if (/crash|reload the module|abort|device lost|RuntimeError|unreachable|memory access|out of memory/i.test(msg) && loaded) {
        // 엔진이 멈춤: 원인 기록하고, 이 모델은 다음부터 이번 방식을 피해서 다시 불러옴
        a.diag = [`모델: ${loaded.name} · 방식: ${loaded.mode} (${loaded.modeId})`, `오류: ${msg}`, envSummary(), '', ...logBuf.filter((l) => !l.startsWith('D ') && !/client connection/i.test(l)).slice(-60)].join('\n');
        prefs.avoid = { ...(prefs.avoid || {}), [loaded.url]: [...new Set([...(prefs.avoid?.[loaded.url] || []), loaded.modeId])] };
        if (prefs.modelMode) delete prefs.modelMode[loaded.url];
        savePrefs();
        crashed = loaded.url;
        a.content = (a.content ? a.content + '\n\n' : '') + `(엔진이 멈췄어: ${loaded.mode} 방식이 이 컴퓨터/폰에선 버거운 것 같아. 더 안전한 방식으로 다시 불러올게.)`;
        a.err = true;
      } else if (!a.content) { a.content = e?.tooLong ? e.message : '답을 만들다가 문제가 생겼어: ' + msg; a.err = true; }
      if (!e?.tooLong && /context|exceed|kv cache/i.test(e?.message || '')) toast('기억 공간이 꽉 찼어. 새 대화를 시작하거나 설정에서 컨텍스트를 늘려줘.');
    }
  } finally {
    cancelAnimationFrame(raf);
    if (!a.err) {
      a.content = stripThink(a.content).trim();
      if (!a.content) { a.content = '(답이 비었어)'; a.empty = true; } // 화면에만 보이고 모델엔 안 보냄
    }
    delete a.pending;
    if (timings?.predicted_per_second) a.stat = `${timings.predicted_per_second.toFixed(1)} 토큰/초`;
    c.updated = Date.now();
    genAbort = null;
    setSending(false);
    save(true);
    if (curConv() === c) renderMsgs();
    if (crashed) {
      // 멈춘 엔진은 못 살려서, 깨끗한 화면에서 다시 불러오기
      loaded = null; updateChip();
      toast('엔진이 멈춰서 다른 방식으로 다시 불러올게');
      try { sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify({ url: crashed, next: 0, plan: null, ts: Date.now(), log: [] })); } catch {}
      setTimeout(() => location.reload(), 2500);
      return;
    }
    if (pendingReload) { pendingReload = false; applyCtx(); }
  }
}
function setSending(on) {
  const b = $('#btnSend');
  b.classList.toggle('stop', on);
  b.setAttribute('aria-label', on ? '멈추기' : '보내기');
  b.innerHTML = on ? '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="1.5"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg>';
}
function autoGrow() {
  const t = $('#input');
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 160) + 'px';
}

// ---------- 대화 목록 ----------
function renderConvs() {
  const list = [...state.convs].sort((a, b) => (b.updated || 0) - (a.updated || 0));
  $('#convList').innerHTML = list.length ? list.map((c) => `<li class="${c.id === state.cur ? 'on' : ''}">
    <button class="cv" data-open="${esc(c.id)}"><b>${esc(c.title || '새 대화')}</b><small>${esc(new Date(c.updated || 0).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }))} · ${c.msgs.length}개</small></button>
    <button class="icon del" data-del="${esc(c.id)}" aria-label="삭제"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 11v6M14 11v6M7 7l1 12h8l1-12M9 7V4h6v3"/></svg></button></li>`).join('')
    : '<li class="none">아직 대화가 없어</li>';
}

// ---------- 설정 ----------
function fillSettings() {
  const s = state.settings;
  $('#sName').value = s.name; $('#sPrompt').value = s.prompt;
  $('#sTemp').value = s.temp; $('#oTemp').textContent = (+s.temp).toFixed(2);
  $('#sMax').value = String(s.maxTokens); $('#sCtx').value = String(s.nCtx);
  $('#personaPresets').innerHTML = PERSONAS.map((p, i) => `<button type="button" class="pill" data-p="${i}">${esc(p.label)}</button>`).join('');
  const env = [
    window.crossOriginIsolated ? `멀티스레드 (${navigator.hardwareConcurrency || '?'}코어)` : '싱글스레드',
    navigator.gpu ? 'WebGPU 있음' : 'WebGPU 없음',
    navigator.onLine ? '온라인' : '오프라인',
  ];
  $('#envInfo').textContent = `앱 버전 ${APP_VERSION} · 실행 환경: ` + env.join(' · ');
  updateChip();
}
async function saveSettings(ev) {
  ev.preventDefault();
  const s = state.settings;
  const nCtx = +$('#sCtx').value;
  s.name = $('#sName').value.trim() || '포켓챗';
  s.prompt = $('#sPrompt').value;
  s.temp = +$('#sTemp').value;
  s.maxTokens = +$('#sMax').value;
  s.nCtx = nCtx;
  if (s.maxTokens > nCtx / 2) s.maxTokens = nCtx / 2;
  save(true); closeSheets(); updateChip(); renderMsgs();
  toast('저장했어');
  applyCtx();
}

function exportData() {
  const data = { app: 'pocketchat', version: 1, exportedAt: new Date().toISOString(), settings: state.settings, convs: state.convs };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  const d = new Date();
  a.href = URL.createObjectURL(blob);
  a.download = `pocketchat-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importData(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data?.app !== 'pocketchat' || !Array.isArray(data.convs)) throw new Error('포켓챗 백업 파일이 아니야');
    const convs = data.convs.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.msgs)).map((c) => ({
      id: c.id, title: String(c.title || '새 대화'), updated: +c.updated || Date.now(), trimNote: !!c.trimNote,
      msgs: c.msgs.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .map((m) => ({ role: m.role, content: m.content, t: +m.t || 0, ...(m.stat ? { stat: String(m.stat) } : {}), ...(m.err ? { err: true } : {}), ...(m.empty ? { empty: true } : {}) })),
    }));
    if (!(await ask(`대화 ${convs.length}개랑 설정을 가져올까? 같은 대화는 백업 내용으로 바뀌어.`, '가져오기'))) return;
    const ids = new Set(convs.map((c) => c.id));
    state.convs = [...convs, ...state.convs.filter((c) => !ids.has(c.id))];
    if (data.settings && typeof data.settings === 'object') {
      const { modelUrl, modelName, ...rest } = data.settings;
      for (const k of Object.keys(DEFAULTS)) if (k in rest && typeof rest[k] === typeof DEFAULTS[k]) state.settings[k] = rest[k];
    }
    save(true); fillSettings(); renderConvs(); renderMsgs();
    applyCtx();
    toast('가져왔어');
  } catch (e) { toast('가져오기 실패: ' + e.message); }
}

// ---------- 이벤트 ----------
{
  $('#btnMenu').onclick = () => { renderConvs(); openSheet($('#drawer')); };
  $('#btnSettings').onclick = () => { fillSettings(); openSheet($('#settings')); };
  $('#btnNew').onclick = newConv;
  $('#btnNew2').onclick = newConv;
  $('#scrim').onclick = closeSheets;
  for (const b of document.querySelectorAll('[data-close]')) b.onclick = closeSheets;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheets(); });
  $('#modelChip').onclick = async () => { if (busy || genAbort) return; await renderSetup(); show('setup'); };
  $('#btnChangeModel').onclick = async () => { if (busy || genAbort) return; closeSheets(); await renderSetup(); show('setup'); };
  $('#btnCancelLoad').onclick = () => loadAbort?.abort();
  $('#btnBack').onclick = () => { if (loaded) enterChat(); };
  $('#btnDiagCopy').onclick = async () => {
    try { await navigator.clipboard.writeText($('#diagText').textContent); toast('복사했어. 채팅에 붙여넣어 줘'); } catch { toast('복사가 안 됐어. 화면을 캡처해 줘'); }
  };
  $('#btnCustomUrl').onclick = () => {
    const u = $('#customUrl').value.trim();
    if (!/^https:\/\/.+\.gguf(\?.*)?$/i.test(u)) { toast('https로 시작하고 .gguf로 끝나는 주소를 넣어줘'); return; }
    loadModel(u.replace('/blob/', '/resolve/'));
  };
  $('#localFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; importLocalFile(f); };

  $('#btnSend').onclick = () => { if (genAbort) genAbort.abort(); else send($('#input').value); };
  $('#input').addEventListener('input', autoGrow);
  $('#input').addEventListener('keydown', (e) => {
    // 폰에선 엔터가 줄바꿈, 하드웨어 키보드에선 엔터로 보내기 (Shift+Enter는 줄바꿈)
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
      e.preventDefault(); $('#btnSend').click();
    }
  });
  $('#msgs').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const c = curConv();
    if (b.dataset.sug) { send(b.dataset.sug); return; }
    if (b.dataset.copy != null && c) {
      try { await navigator.clipboard.writeText(c.msgs[+b.dataset.copy].content); toast('복사했어'); } catch { toast('복사가 안 됐어'); }
    }
    if (b.dataset.diag != null && c) {
      try { await navigator.clipboard.writeText(c.msgs[+b.dataset.diag].diag || ''); toast('복사했어. 채팅에 붙여넣어 줘'); } catch { toast('복사가 안 됐어'); }
    }
    if (b.dataset.regen != null && c && !genAbort) {
      if (!loaded) { toast('먼저 모델을 골라줘'); return; }
      c.msgs.splice(+b.dataset.regen, 1);
      generate(c);
    }
  };
  $('#convList').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.open) {
      if (genAbort) { toast('답하는 중엔 못 바꿔'); return; }
      state.cur = b.dataset.open; save(); closeSheets();
      if (busy) return; // 모델 불러오는 중이면 끝난 뒤 이 대화가 열림
      if (loaded) enterChat(); else { show('chat'); renderMsgs(); }
    } else if (b.dataset.del) {
      if (genAbort && b.dataset.del === state.cur) { toast('답하는 중엔 못 지워'); return; }
      if (!(await ask('이 대화를 지울까?', '지우기'))) return;
      state.convs = state.convs.filter((c) => c.id !== b.dataset.del);
      if (state.cur === b.dataset.del) { state.cur = null; ensureConv(); renderMsgs(); }
      save(true); renderConvs();
    }
  };
  $('#setForm').onsubmit = saveSettings;
  $('#sTemp').oninput = () => ($('#oTemp').textContent = (+$('#sTemp').value).toFixed(2));
  $('#personaPresets').onclick = (e) => {
    const p = PERSONAS[+e.target.closest('[data-p]')?.dataset.p]; if (!p) return;
    $('#sName').value = p.name; $('#sPrompt').value = p.prompt;
  };
  $('#btnExport').onclick = exportData;
  $('#importFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; importData(f); };
  $('#btnWipe').onclick = async () => {
    if (genAbort) { toast('답하는 중엔 못 지워'); return; }
    if (!(await ask('대화를 전부 지울까? 되돌릴 수 없어.', '전부 지우기'))) return;
    state.convs = []; state.cur = null; ensureConv(); save(true); closeSheets(); renderMsgs();
  };
  window.addEventListener('online', () => document.body.classList.remove('offline'));
  window.addEventListener('offline', () => document.body.classList.add('offline'));
}

// ---------- 시작 ----------
async function start() {
  if (!navigator.onLine) document.body.classList.add('offline');
  updateChip();
  // 불러오기 도중 새로고침한 거면 다음 방식으로 이어서
  const pend = takePendingAttempt();
  if (pend) { logBuf.push(...(pend.log || [])); loadModel(pend.url, pend.next, pend.plan); return; }
  const last = state.settings.modelUrl;
  const cached = await cachedModels();
  if (last && cached.some((m) => m.url === last)) {
    loadModel(last);
  } else {
    await renderSetup();
    show('setup');
  }
}

// 서비스워커: 오프라인 실행 + 멀티스레드용 cross-origin isolation 헤더
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW 등록 실패', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // 처음 설치 직후: 멀티스레드를 켜려면 한 번 새로고침이 필요해 (모델 로딩 전일 때만)
    if (!window.crossOriginIsolated && !loaded && !busy && !sessionStorage.getItem('coi-reloaded')) {
      sessionStorage.setItem('coi-reloaded', '1');
      location.reload();
    }
  });
}

start();
