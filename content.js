// 제타 페이지 안에서 실행된다. 사이드 패널의 요청을 받아 화면을 읽거나 칸을 채운다.
// 제타의 class 이름은 자주 바뀔 수 있어서, 화면에 보이는 문구(placeholder, 버튼 글자)로 요소를 찾는다.

const SELECTORS = {
  titlePlaceholder: "제목을 입력해주세요",
  descriptionPlaceholder: "상황, 관계, 세계관",
  characterNamePlaceholder: "짧은 이름이 부르기 편해요",
  characterDescriptionPlaceholder: "캐릭터의 특징, 행동, 감정 표현",
  questPlaceholder: "봉인된 문 열기", // 초기 퀘스트 칸: "예: 🚪 봉인된 문 열기"
  addQuestButton: /퀘스트 추가/,
};

function isEditPage() {
  return /\/plots\/[^/]+\/edit/.test(location.pathname);
}

function findByPlaceholder(part) {
  return [...document.querySelectorAll("input, textarea")].find((el) =>
    (el.placeholder || "").includes(part)
  );
}

function questInputs() {
  return [...document.querySelectorAll("input, textarea")].filter((el) =>
    (el.placeholder || "").includes(SELECTORS.questPlaceholder)
  );
}

function findAddQuestButton() {
  return [...document.querySelectorAll("button")].find((b) =>
    SELECTORS.addQuestButton.test(b.textContent || "")
  );
}

// React가 관리하는 입력칸은 value만 바꾸면 화면 상태에 반영되지 않는다.
// 원래 value setter를 호출한 뒤 input 이벤트를 보내야 React가 바뀐 값을 받아들인다.
function setNativeValue(el, value) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(check, timeoutMs = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (check()) return true;
    await sleep(100);
  }
  return false;
}

function readPlot() {
  if (!isEditPage()) {
    return { ok: false, reason: "제타 플롯 제작 화면이 아니에요." };
  }
  const titleEl = findByPlaceholder(SELECTORS.titlePlaceholder);
  const descriptionEl = findByPlaceholder(SELECTORS.descriptionPlaceholder);
  // 칸이 화면에 없는 것과 칸이 비어 있는 것은 다른 상황이라 따로 알린다.
  if (!titleEl && !descriptionEl) {
    return { ok: false, reason: "제목·설명 칸을 찾지 못했어요. 제작 화면의 '프롬프트' 탭을 열고 다시 눌러 주세요." };
  }
  const title = titleEl?.value || "";
  const description = descriptionEl?.value || "";
  const characterName = findByPlaceholder(SELECTORS.characterNamePlaceholder)?.value || "";
  const characterDescription = findByPlaceholder(SELECTORS.characterDescriptionPlaceholder)?.value || "";
  if (!title && !description && !characterDescription) {
    return { ok: false, reason: "제목·설명이 비어 있어요. 플롯 내용을 먼저 쓰거나 패널에 직접 붙여 넣어 주세요." };
  }
  return { ok: true, title, description, characterName, characterDescription };
}

async function fillQuests(quests) {
  if (!isEditPage()) {
    return { ok: false, reason: "제타 플롯 제작 화면이 아니에요." };
  }
  if (!findAddQuestButton() && questInputs().length === 0) {
    return { ok: false, reason: "초기 퀘스트 입력 화면을 찾지 못했어요. '에피소드' 탭 > '플러그인 시작 설정'을 열어 주세요." };
  }

  for (let i = 0; i < quests.length; i++) {
    if (questInputs().length <= i) {
      const button = findAddQuestButton();
      if (!button) return { ok: false, filled: i, reason: "'퀘스트 추가' 버튼을 찾지 못했어요." };
      button.click();
      const appeared = await waitFor(() => questInputs().length > i);
      if (!appeared) return { ok: false, filled: i, reason: `${i + 1}번째 칸이 생기지 않았어요.` };
    }
    setNativeValue(questInputs()[i], quests[i]);
  }

  // 값이 실제로 남아 있는지 다시 확인한다 (React가 되돌리는 경우 대비).
  await sleep(300);
  const inputs = questInputs();
  const mismatched = quests
    .map((q, i) => (inputs[i]?.value === q ? null : i + 1))
    .filter(Boolean);
  if (mismatched.length) {
    return { ok: false, filled: quests.length, reason: `${mismatched.join(", ")}번 칸에 값이 남지 않았어요. 복사 버튼으로 직접 붙여 넣어 주세요.` };
  }

  const extra = inputs.length - quests.length;
  return { ok: true, filled: quests.length, extra: Math.max(0, extra) };
}

// 채팅 내부 창(chat.js)이 보낸 동작 기록을 콘솔에 남긴다. 동작 확인용.
// 내부 창이 대화방 id를 물으면 이 페이지 주소에서 꺼내 알려준다 (진행을 대화방마다 따로 저장하려고).
window.addEventListener("message", (e) => {
  if (e.origin !== "https://frame.pingpong.ai" || !e.data) return;
  if (e.data.zedLog) trace(JSON.stringify(e.data.zedLog));
  if (e.data.zedAskRoom && !askSeen) {
    askSeen = true;
    trace("채팅 창 연결 요청 받음");
  }
  if (e.data.zedAskRoom && currentRoom()) e.source.postMessage(roomInfo(), e.origin);
});

let askSeen = false;
// 광고 스크립트가 콘솔 앞부분을 가려서, 같은 기록을 <html data-zed-log>에도 최근 20줄 남긴다.
function trace(text) {
  console.log("[ZED]", text);
  const lines = (document.documentElement.dataset.zedLog || "").split("\n").filter(Boolean);
  document.documentElement.dataset.zedLog = [...lines, text].slice(-20).join("\n");
}
trace("바깥 페이지 시작 " + chrome.runtime.getManifest().version);

// 내부 창에 알려 줄 정보: 대화방 id와 대화 상대 캐릭터 이름(머리글).
// 캐릭터 이름은 설계를 그 캐릭터의 대화에만 적용하려고 쓴다.
function roomInfo() {
  const header = document.querySelector("header");
  const character = header ? header.innerText.split("\n")[0].trim() : "";
  return { zedRoom: currentRoom(), zedCharacter: character };
}

function currentRoom() {
  const m = location.pathname.match(/\/rooms\/([^/?#]+)/);
  return m ? m[1] : null;
}

// 제타는 페이지를 새로 불러오지 않고 주소만 바꾸므로(새로하기 등), 주소가 바뀌면 내부 창에 알린다.
// 머리글(캐릭터 이름)이 늦게 그려질 수 있어 이름이 바뀌어도 다시 알린다.
let lastSent = "";
setInterval(() => {
  const info = roomInfo();
  const key = `${info.zedRoom}|${info.zedCharacter}`;
  if (!info.zedRoom || key === lastSent) return;
  // 아직 frame.pingpong.ai로 넘어가지 않은 창은 바깥과 같은 출처라 location을 읽을 수 있다. 그때 보내면 오류가 나고 버려진다.
  const ready = [...document.querySelectorAll('iframe[src*="frame.pingpong.ai"]')].filter((f) => {
    try {
      void f.contentWindow.location.href;
      return false;
    } catch {
      return true;
    }
  });
  if (!ready.length) return;
  lastSent = key;
  ready.forEach((f) => {
    try {
      f.contentWindow && f.contentWindow.postMessage(info, "https://frame.pingpong.ai");
    } catch (e) {
      // iframe이 아직 frame.pingpong.ai로 진입하기 전이라 origin이 안 맞을 수 있음. 1초 뒤 다음 턴에 다시 시도.
    }
  });
}, 1000);

// 채팅 창 바깥(대화 목록 미리보기 등)에 지침이 보이면 지운다. 규칙은 directive.js의 stripDirectives와 같다.
const OUTER_DIRECTIVE = /\s*⟦[^⟧]*⟧/g;
function hideOuterDirectives() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (walker.currentNode.nodeValue.includes("⟦")) nodes.push(walker.currentNode);
  nodes.forEach((n) => (n.nodeValue = n.nodeValue.replace(OUTER_DIRECTIVE, "")));
}
new MutationObserver(hideOuterDirectives).observe(document.documentElement, { subtree: true, childList: true, characterData: true });

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "READ_PLOT") {
    sendResponse(readPlot());
    return false;
  }
  if (message.type === "FILL_QUESTS") {
    fillQuests(message.quests).then(sendResponse);
    return true; // 비동기 응답
  }
  return false;
});
