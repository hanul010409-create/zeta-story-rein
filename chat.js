// 제타 채팅 화면(frame.pingpong.ai 내부 창) 안에서 동작한다. 플레이어에게는 아무것도 보이지 않는다.
// 1) 보내는 순간 메시지 끝에 지금 단계의 지침을 한 줄로 붙인다.
// 2) 화면의 말풍선에서 지침을 지운다.
// 3) 다음 메시지를 보낼 때 지난 AI 답을 보고 완료 단어나 강제 마무리 여부로 다음 단계로 넘긴다.
// 규칙은 directive.js에 있고, 여기서는 화면과 저장소만 다룬다.

let story = null;
let progress = { ...START_PROGRESS };
let enabled = false;
let roomId = null; // 바깥 제타 페이지(content.js)가 알려준다. 진행은 대화방마다 따로 저장한다.
let character = ""; // 지금 대화 상대 캐릭터 이름 (바깥 페이지 머리글)
let showNotebook = false; // 단서 수첩 (사이드 패널에서 켬)
let watchToken = 0; // 답 감시를 취소하는 번호
let bypass = false; // 우리가 대신 누르는 전송 클릭은 다시 가로채지 않는다
let sending = false;

// ---------- 저장소 ----------
// rooms: { [대화방 id]: { progress, lastSnippet, lastForced } } — 새 대화방은 1단계부터 시작한다.
async function loadState() {
  const s = await chrome.storage.local.get(["story", "rooms", "enabled", "notebook"]);
  story = s.story || null;
  enabled = !!s.enabled;
  showNotebook = !!s.notebook;
  renderNotebook((s.rooms || {})[roomId]);
  // 보내는 중에는 메모리의 진행을 덮지 않는다. 판정 뒤 저장 전 사이에 저장소가 바뀌면
  // (사이드 패널 입력 등) 옛 진행으로 되돌아가 단계 넘김이 사라졌다 (12-16 리뷰 M1).
  if (sending) return;
  const room = (s.rooms || {})[roomId] || {};
  progress = room.progress || { ...START_PROGRESS };
}
async function getRoom() {
  const { rooms } = await chrome.storage.local.get("rooms");
  return (rooms || {})[roomId] || {};
}
async function saveRoom(patch) {
  const { rooms } = await chrome.storage.local.get("rooms");
  const all = rooms || {};
  all[roomId] = { ...(all[roomId] || {}), ...patch };
  await chrome.storage.local.set({ rooms: all, currentRoom: roomId });
}
chrome.storage.onChanged.addListener(loadState);

// 대화방 id는 바깥 페이지 주소에만 있으므로 content.js에게 묻고, 바뀌면 알려받는다.
window.addEventListener("message", async (e) => {
  if (e.origin !== "https://zeta-ai.io" || !e.data || !e.data.zedRoom) return;
  const before = character;
  character = e.data.zedCharacter || character;
  if (e.data.zedRoom === roomId) {
    // 캐릭터 이름(머리글)이 대화방 id보다 늦게 올 수 있다. 오면 적용 여부를 다시 따져 수첩을 그린다.
    if (character === before) return;
    await loadState();
    return log("캐릭터 확인", { 캐릭터: character, 적용: active() });
  }
  roomId = e.data.zedRoom;
  // currentRoom은 메시지를 보낼 때(saveRoom)만 바꾼다. 방을 열기만 해도 바꾸면 다른 캐릭터 방을 열었을 때
  // 사이드 패널의 진행 표시와 초기화 버튼이 그 방을 가리켰다 (12-16 리뷰 M2).
  try {
    await loadState();
  } catch (err) {
    return log("불러오기 오류", { 내용: String((err && err.stack) || err).slice(0, 300) });
  }
  log("불러옴", {
    버전: typeof chrome.runtime?.getManifest === "function" ? chrome.runtime.getManifest().version : "?",
    수첩: showNotebook,
    대화방: roomId.slice(0, 8),
    캐릭터: character,
    적용: active(),
    완료_단어: story && story.steps ? story.steps.map((st) => (st.words || []).join("/")) : [],
    진행: progress,
  });
});
window.parent.postMessage({ zedAskRoom: true }, "https://zeta-ai.io"); // 받는 쪽을 제타로 한정 (12-16 리뷰 L2)
// 새로고침 직후에는 바깥 페이지가 아직 준비 전이거나 머리글이 비어 있을 수 있다.
// 대화방과 캐릭터 이름을 알 때까지 다시 묻는다 (최대 30초).
let asked = 0;
const askRoom = setInterval(() => {
  if ((roomId && character) || ++asked > 30) return clearInterval(askRoom);
  window.parent.postMessage({ zedAskRoom: true }, "https://zeta-ai.io");
}, 1000);

// 설계를 쓸 캐릭터를 정해 두었으면 그 캐릭터의 대화에서만 지침을 붙인다
// (다른 캐릭터와 대화할 때 엉뚱한 지침이 붙지 않게). 비워 두면 모든 대화에 적용.
function sameName(a, b) {
  return String(a || "").replace(/\s/g, "") === String(b || "").replace(/\s/g, "");
}
function forThisChat() {
  return !story || !story.character || sameName(story.character, character);
}
function active() {
  return enabled && story && story.steps && story.steps.length > 0 && forThisChat();
}
// 기록만 하는 경우: 적용이 꺼져 있고 설계한 캐릭터와의 대화일 때만.
// (12-16 리뷰 M2: 다른 캐릭터 대화까지 기록해 currentRoom이 바뀌고, 사이드 패널의 진행 표시와 초기화 버튼이 그 방을 가리켰음)
function observing() {
  return !enabled && forThisChat();
}

// 지침을 붙여 보낼 준비가 됐는지. 안 됐으면 가로채지 않고 제타가 원래대로 보내게 둔다
// (가로챈 뒤 멈추면 Enter를 눌러도 아무 일이 없게 됨).
function ready() {
  return !!(roomId && findInput() && findSendButton());
}

// 실험 기록용 상세 로그. true면 AI 답 원문과 나온 완료 단어까지 콘솔에 남긴다 (12-10 비교 실험에 사용).
// 제출본은 false: 단계·턴 같은 진행 기록만 남는다.
const DEBUG = false;

// 확인용 기록: 바깥 제타 페이지(content.js)가 받아 콘솔에 [ZED]로 남긴다.
function log(msg, data) {
  window.parent.postMessage({ zedLog: { msg, data } }, "https://zeta-ai.io");
}

// ---------- 화면 요소 ----------
function findInput() {
  return document.querySelector('textarea[placeholder*="내용 입력"]') || document.querySelector("textarea");
}
function findSendButton() {
  return document.querySelector('button[aria-label="Send"]');
}
// AI 답 글자 가져오기: 화면 전체 글자에서 플레이어가 방금 보낸 말 뒤에 나온 부분.
// (말풍선 class로 찾는 방식은 실제 제타 화면에서 답을 하나도 못 찾았다 — 12-10 시험)
function replyAfter(snippet) {
  // 제타는 *지문*을 기울임으로 보여주며 별표를 지우고, 줄바꿈도 바꾼다.
  // 그래서 위치는 별표와 공백을 모두 뺀 글자끼리 비교해 찾고 (12-10 시험: 별표 때문에 표시를 못 찾음),
  // 돌려주는 답은 띄어쓰기를 살린 원래 글자로 준다 (낱말 경계로 완료 단어를 판정하려고).
  const raw = document.body.innerText;
  let flat = "";
  const rawIndex = []; // flat의 i번째 글자가 raw의 몇 번째 글자인지
  for (let i = 0; i < raw.length; i++) {
    if (/[*\s]/.test(raw[i])) continue;
    flat += raw[i];
    rawIndex.push(i);
  }
  const at = flat.lastIndexOf(snippet);
  if (at === -1) return "";
  const end = at + snippet.length;
  const start = end < rawIndex.length ? rawIndex[end] : raw.length;
  return stripDirectives(raw.slice(start)).replace(/\s+/g, " ").trim();
}

function squash(text) {
  return String(text || "").replace(/[*\s]/g, "");
}

function setNativeValue(el, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(check, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (check()) return true;
    await sleep(20);
  }
  return check();
}

// 제타는 입력창 글자색을 !important로 정해 두어서 같은 우선순위로 덮어야 한다 (12-10 실제 화면 확인).
function concealInput(input) {
  const s = input.style;
  const set = {
    color: "transparent",
    "-webkit-text-fill-color": "transparent",
    "caret-color": "transparent",
    "max-height": `${input.offsetHeight}px`,
    overflow: "hidden",
  };
  const before = Object.keys(set).map((k) => [k, s.getPropertyValue(k), s.getPropertyPriority(k)]);
  Object.entries(set).forEach(([k, v]) => s.setProperty(k, v, "important"));
  return () => before.forEach(([k, v, p]) => (v ? s.setProperty(k, v, p) : s.removeProperty(k)));
}

// ---------- 단서 수첩 ----------
function renderNotebook(room) {
  if (typeof Notebook === "undefined") return;
  const on = showNotebook && active() && !!roomId;
  const notes = ((room && room.notes) || []).filter((n) => !n.rejected && n.designId === (story.designId || ""));
  Notebook.render(on, notes, on ? diaryOf(room) : null);
}

// ---------- 히든 장면 ----------
// rooms[id].secret = { designId, scene, turns, names, done }. 설계나 장면 내용이 바뀌면 처음부터다.
function secretOf(room) {
  const secret = room && room.secret;
  if (!secret || secret.designId !== (story.designId || "")) return null;
  return secret.scene === (story.secret && story.secret.scene) ? secret : null;
}
function diaryOf(room) {
  const secret = secretOf(room);
  if (!secret || !secret.done || !story.secret) return null;
  return { title: story.secret.title || "비밀 일기", text: story.secret.diary };
}
async function openDiary() {
  const room = await getRoom();
  const secret = secretOf(room);
  if (!secret || secret.done || secret.turns < SECRET_TURNS) return;
  await saveRoom({ secret: { ...secret, done: true } });
  const diary = diaryOf({ secret: { ...secret, done: true } });
  if (diary && showNotebook && typeof Notebook !== "undefined") Notebook.diary(diary);
  log("보상 열림", {});
}

// 답에서 지금 단계까지의 단서를 찾으면 기록하고 카드를 띄운다. 진행 판정은 바꾸지 않는다.
// 최대 턴을 넘겨 강제로 지나간 단계의 단서가 나중에 나와도 담는다 (12-26 실제 화면: 열쇠가 문양 단계에서 나옴).
// 지금 단계의 단서를 찾았으면 true (watchReply가 감시를 멈춘다).
async function recordClue(stepIndex, reply) {
  if (!showNotebook || !active()) return false;
  const room = await getRoom();
  const turn = (room.turnLog || []).filter((t) => t.type === "send").length;
  let notes = room.notes || [];
  let added = null;
  let current = false;
  story.steps.slice(0, stepIndex + 1).forEach((step, i) => {
    const evidence = findEvidence(step, reply);
    if (!evidence) return;
    if (i === stepIndex) current = true;
    const note = makeNote(step, i, evidence, turn, story.designId);
    const next = addNote(notes, note);
    if (!next) return;
    notes = next;
    added = note; // 여러 개면 가장 뒤 단계의 카드를 띄운다. 나머지는 수첩 목록에 있다.
  });
  if (!added) return current;
  const forRoom = roomId;
  await saveRoom({ notes });
  if (typeof Notebook !== "undefined") Notebook.card(added, () => rejectNote(forRoom, added));
  return current;
}

async function rejectNote(forRoom, note) {
  if (forRoom !== roomId) return;
  const room = await getRoom();
  const notes = (room.notes || []).map((n) => (n.evidence.ts === note.evidence.ts ? { ...n, rejected: true } : n));
  await saveRoom({ notes });
}

// 답이 3초 동안 그대로이고 단서가 있으면 기록한다. 답이 늦게 오거나 끊겨 올 수 있어 90초까지 본다.
// 감시가 사라지거나 놓친 경우는 다음 전송 때 judgeLastReply에서 다시 본다.
async function watchReply(snippet, stepIndex, lastSecretTurn) {
  const token = ++watchToken;
  const room = roomId;
  let previous = "";
  let stable = 0;
  for (let i = 0; i < 180; i++) {
    await sleep(500);
    if (token !== watchToken || room !== roomId) return;
    const reply = replyAfter(snippet);
    stable = reply && reply === previous ? stable + 1 : 0;
    previous = reply;
    if (stable < 6) continue;
    const found = await recordClue(stepIndex, reply);
    // 히든 장면의 마지막 답이 끝났으면 보상을 연다.
    if (lastSecretTurn) return openDiary();
    if (found) return;
  }
}

// ---------- 지난 답 판단 ----------
// 지난 턴의 AI 답을 지금 판단한다. 답을 기다리는 타이머는 제타 페이지가 중간에
// 새로 그려지면 사라지므로, 다음 메시지를 보내는 순간에 판단한다 (12-10 시험).
async function judgeLastReply() {
  const last = await getRoom();
  if (!last.lastSnippet && !last.lastForced) return;
  const reply = last.lastSnippet ? replyAfter(last.lastSnippet) : "";
  const before = progress.stepIndex;
  if (reply) await recordClue(before, reply);
  // 히든 장면의 답은 단계 진행에 넣지 않는다.
  if (last.lastSecret) {
    await openDiary();
    await saveRoom({ lastSnippet: "", lastSecret: false });
    return;
  }
  progress = onReply(story, progress, reply, !!last.lastForced);
  // 턴별 원자료: 판정에 쓴 답 원문과 근거를 남긴다. 순서 위반 등 집계는 나중에 이 기록으로 한다.
  const turnLog = [
    ...(last.turnLog || []),
    {
      ts: Date.now(),
      type: "reply",
      stepIndexBefore: before,
      stepIndexAfter: progress.stepIndex,
      forcedApplied: !!last.lastForced,
      foundWords: foundWords(reply),
      leaked: /지침|단계/.test(reply),
      reply: reply.slice(0, 500),
    },
  ];
  // 판정 결과를 바로 저장하고 표시를 지운다. 전송이 실패해도 같은 답을 다시 판정하지 않는다 (12-16 리뷰 M1).
  await saveRoom({ progress, lastSnippet: "", lastForced: false, turnLog });
  log("지난 답 확인", {
    답_길이: reply.length,
    단계_넘김: progress.stepIndex !== before,
    지금_단계: progress.stepIndex + 1,
    이유: progress.stepIndex !== before ? (last.lastForced ? "강제 마무리" : "완료 단어") : "그대로",
    // 실험 기록용: 이 답에 나온 모든 단계의 완료 단어(다음 단계 것이 먼저 나왔는지), 지침 누출 여부, 답 원문
    ...(DEBUG ? { 나온_단어: foundWords(reply), 누출: /지침|단계/.test(reply), 답: reply.slice(0, 700) } : {}),
  });
}

function foundWords(reply) {
  return (story.steps || []).flatMap((st, i) =>
    (st.words || []).filter((w) => w && w.trim() && hasWord(reply, w)).map((w) => `${i + 1}:${w.trim()}`)
  );
}

// 적용을 끈 상태: 지침은 붙이지 않고, 같은 기준으로 기록만 한다 (지침 있음/없음 비교 실험용).
// 플레이어 화면과 전송에는 아무 영향이 없다.
async function observeOnly() {
  const input = findInput();
  const text = input ? input.value.trim() : "";
  if (!text || !roomId || !story || !story.steps || !story.steps.length || sending) return;
  sending = true;
  try {
    await judgeLastReply();
    progress = onSend(progress);
    const sentRoom = await getRoom();
    const turnLog = [
      ...(sentRoom.turnLog || []),
      {
        ts: Date.now(),
        type: "send",
        mode: "observe",
        stepIndex: progress.stepIndex,
        turnsInStep: progress.turnsInStep,
        forced: false,
        directive: null,
      },
    ];
    await saveRoom({ progress, lastSnippet: squash(text).slice(-20), lastForced: false, lastSecret: false, turnLog });
  } finally {
    sending = false;
  }
  log("보냄(지침 없음)", { 단계: progress.stepIndex + 1, 턴: progress.turnsInStep });
}

// ---------- 1) 보내기 가로채기 ----------
async function sendWithDirective() {
  if (sending) return;
  const input = findInput();
  const button = findSendButton();
  if (!input || !button || !roomId) return; // ready()에서 걸러지므로 여기 오지 않는다
  const text = input.value.trim();
  if (!text) return;
  sending = true;
  watchToken++; // 지난 답 감시는 여기서 끝낸다
  // 저장까지 끝난 뒤에 sending을 푼다. 중간에 오류가 나도 풀리게 finally에 둔다.
  try {
    // 지난 턴의 AI 답을 지금 판단한다. 답을 기다리는 타이머는 제타 페이지가 중간에
    // 새로 그려지면 사라지므로, 다음 메시지를 보내는 순간에 판단한다 (12-10 시험).
    await judgeLastReply();

    // 단서 조합이 갖춰지면 히든 장면을 연다. 단서는 수첩이 켜져 있어야 모인다.
    const room = await getRoom();
    let secret = secretOf(room);
    if (!secret && showNotebook) {
      const names = secretReady(story, room.notes);
      if (names) secret = { designId: story.designId || "", scene: story.secret.scene, turns: 0, names, done: false };
    }
    const inSecret = !!secret && !secret.done && secret.turns < SECRET_TURNS && !!story.secret;
    const { text: directive, forced } = inSecret
      ? { text: buildSecretDirective(story, secret.turns + 1, secret.names), forced: false }
      : buildDirective(story, progress);
    const finalText = directive && !hasDirective(text) ? `${text} ${directive}` : text;
    // 지침을 넣은 입력창이 전송 전에 잠깐 보이지 않게 글자를 투명하게 하고 높이를 고정한다 (12-10 시연: 전송마다 지침이 비침).
    const restore = concealInput(input);
    setNativeValue(input, finalText);
    await sleep(80); // React가 바뀐 값을 상태에 반영할 시간

    bypass = true;
    button.click();
    bypass = false;

    // 전송되어 입력창이 비면 되돌린다. 전송이 안 됐으면 플레이어가 쓴 글자로 돌려놓고 턴도 세지 않는다.
    const sent = await waitFor(() => !hasDirective(input.value), 2000);
    if (!sent) setNativeValue(input, text);
    restore();
    if (!sent) return log("전송 안 됨 — 입력을 되돌림", {});

    if (inSecret) {
      secret = { ...secret, turns: secret.turns + 1 };
      const turnLog = [
        ...((await getRoom()).turnLog || []),
        { ts: Date.now(), type: "send", mode: "secret", secretTurn: secret.turns, directive },
      ];
      const snippet = squash(text).slice(-20);
      await saveRoom({ secret, lastSnippet: snippet, lastForced: false, lastSecret: true, turnLog });
      if (secret.turns === 1 && typeof Notebook !== "undefined") Notebook.notice("히든 장면이 열렸어요", secret.names.join(" + "));
      if (showNotebook) watchReply(snippet, progress.stepIndex, secret.turns === SECRET_TURNS);
      log("보냄(히든 장면)", { 턴: secret.turns });
      return;
    }

    progress = onSend(progress);
    // 턴별 원자료: 이번에 붙인 지침과 지금 단계·턴을 남긴다.
    const sentRoom = await getRoom();
    const turnLog = [
      ...(sentRoom.turnLog || []),
      {
        ts: Date.now(),
        type: "send",
        mode: "directive",
        stepIndex: progress.stepIndex,
        turnsInStep: progress.turnsInStep,
        forced,
        directive: directive || null,
      },
    ];
    // 플레이어 말(별표·공백 제외)의 마지막 20자를 표시로 저장해, 다음 턴에 그 뒤에 나온 글자를 답으로 본다.
    await saveRoom({ progress, lastSnippet: squash(text).slice(-20), lastForced: forced, lastSecret: false, turnLog });
    if (showNotebook) watchReply(squash(text).slice(-20), progress.stepIndex);
    const step = story.steps[progress.stepIndex];
    const p = step ? pace(step, story) : null;
    log("보냄", { 단계: progress.stepIndex + 1, 턴: progress.turnsInStep, 강제마무리: forced, 속도: p ? `${p.min}~${p.max}턴` : "결말" });
  } finally {
    sending = false;
  }
}

document.addEventListener(
  "keydown",
  (e) => {
    if (bypass || e.key !== "Enter" || e.shiftKey || e.target !== findInput()) return;
    if (!active()) {
      if (observing() && !e.isComposing && e.keyCode !== 229) observeOnly();
      return;
    }
    if (!ready()) return log("준비 안 됨 — 지침 없이 원래대로 보냄", { 대화방: !!roomId, 전송버튼: !!findSendButton() });
    e.preventDefault();
    e.stopImmediatePropagation();
    // 한글 입력 중 Enter는 마지막 글자가 확정된 뒤에 보낸다.
    if (e.isComposing || e.keyCode === 229) setTimeout(sendWithDirective, 30);
    else sendWithDirective();
  },
  true
);

document.addEventListener(
  "click",
  (e) => {
    if (bypass || !e.target.closest('button[aria-label="Send"]')) return;
    // 기록만 하는 경우 클릭도 센다 (12-16 리뷰 L3: Enter만 세고 클릭은 안 셌음)
    if (!active()) {
      if (observing()) observeOnly();
      return;
    }
    if (!ready()) return log("준비 안 됨 — 지침 없이 원래대로 보냄", { 대화방: !!roomId });
    e.preventDefault();
    e.stopImmediatePropagation();
    sendWithDirective();
  },
  true
);

// ---------- 2) 화면에서 지침 숨기기 ----------
function hideDirectives(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    if (hasDirective(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
  }
  nodes.forEach((n) => (n.nodeValue = stripDirectives(n.nodeValue)));
}

new MutationObserver(() => hideDirectives(document.body)).observe(document.documentElement, {
  subtree: true,
  childList: true,
  characterData: true,
});
hideDirectives(document.body);
