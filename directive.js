// 이야기 고삐의 핵심 규칙. 입력을 받아 결과만 돌려주는 순수 함수들이다.
// 채팅 화면(chat.js), 사이드 패널, 테스트(node --test)에서 함께 쓴다.
//
// story    = { endings: ["함께 탈출한다", ...], steps: [{ goal, clue, words: ["지하실"], minTurns, maxTurns }, ...], totalTurns, character }
// progress = { stepIndex: 0, turnsInStep: 0, forced: false, clueShown: false }
//
// 단계의 속도 (12-10: 플롯마다 속도가 달라 고정 3·6턴은 실제와 거리가 멀다).
//   크리에이터는 플롯 전체를 몇 턴쯤 플레이할지(totalTurns)만 적으면, 단계마다 최대 턴 = 전체 ÷ 단계 수,
//   최소 턴 = 최대의 1/5 (최소 1)로 자동으로 정해진다. 단계마다 직접 고칠 수도 있다.
//   minTurns: 이보다 빨리 다음 단계로 넘기지 않는다 (단서가 몰려 나와 이야기가 압축되는 것을 막음)
//   maxTurns: 이 단계의 maxTurns번째 메시지에 "이번 장면에서 목표를 이룰 것"을 붙이고, 그 뒤 무조건 넘긴다 (강제 마무리).
//     turnsInStep은 이번 메시지를 보내기 전까지 보낸 수라서 maxTurns - 1과 비교한다 (12-16 리뷰: 한 턴 밀려 있었음).
//   최소~최대의 앞쪽 1/3은 단서를 암시, 그 뒤는 분명히 드러내게 한다
//   (12-10 시연: "암시"만으로는 이 모델이 단서를 거의 내지 않았고, 암시 구간이 길면 이야기가 흘러감).
// 근거: 제타 1인 하루 평균 이용 2시간 14분~2시간 46분, 1분에 1턴쯤 → 하루 100~160턴을 여러 캐릭터에 나눠 씀.
//   한 플롯을 한 번에 30~60턴 플레이한다고 보고 기본 전체 턴을 40으로 둔다 (추정, 실제 분포는 공개 자료 없음).
const DEFAULT_TOTAL_TURNS = 40;

const OPEN = "⟦";
const CLOSE = "⟧";

function num(v, fallback) {
  return Number.isInteger(v) && v >= 0 ? v : fallback;
}

// 단계를 따로 정하지 않았을 때 쓰는 값: 전체 턴을 단계 수로 나눈다.
function storyDefaults(story) {
  const count = Math.max(((story && story.steps) || []).length, 1);
  const total = num(story && story.totalTurns, DEFAULT_TOTAL_TURNS) || DEFAULT_TOTAL_TURNS;
  const max = Math.max(2, Math.round(total / count));
  const min = Math.max(1, Math.round(max / 5));
  return { min, max };
}

// 단계의 최소·최대 턴과 "분명히"가 시작되는 턴. 최대는 최소보다 작을 수 없다.
function pace(step, story) {
  const d = storyDefaults(story);
  const min = num(step && step.minTurns, d.min);
  const max = Math.max(num(step && step.maxTurns, d.max), min, 1);
  const clearAt = min + Math.ceil((max - min) / 3);
  return { min, max, clearAt };
}

function oneLine(text) {
  // 제타 입력창은 줄바꿈이 들어가면 그 자리에서 전송하므로 반드시 한 줄로 만든다.
  // 지침 괄호가 크리에이터 글에 섞이면 지침이 중간에 닫혀 화면에 새므로 지운다 (12-16 리뷰).
  return String(text || "").replace(/[⟦⟧]/g, "").replace(/\s+/g, " ").trim();
}

// 이번 턴에 플레이어 메시지 끝에 붙일 지침을 만든다.
// 반환: { text, forced } — forced가 true면 이번 턴이 끝나면 다음 단계로 넘긴다.
function buildDirective(story, progress) {
  const steps = (story && story.steps) || [];
  const endings = ((story && story.endings) || []).map(oneLine).filter(Boolean);
  const endingLine = endings.length ? ` 이 이야기는 결국 '${endings.join("' 또는 '")}' 쪽으로 향한다.` : "";

  if (steps.length === 0) return { text: "", forced: false };

  const index = progress.stepIndex;
  if (index >= steps.length) {
    const body = endings.length
      ? `정해진 단계를 모두 지났다. 이제 '${endings.join("' 또는 '")}' 중 지금까지의 흐름에 맞는 결말로 이야기를 이끌 것.`
      : "정해진 단계를 모두 지났다. 이야기를 결말로 이끌 것.";
    return { text: wrap(body), forced: false };
  }

  const step = steps[index];
  const goal = oneLine(step.goal);
  const clue = oneLine(step.clue);
  const turns = progress.turnsInStep;
  const { max, clearAt } = pace(step, story);

  let clueLine;
  let forced = false;
  if (turns >= max - 1) {
    forced = true;
    // 조사(을/를, 이/가)가 단어에 따라 달라지므로 따옴표 앞에 콜론을 둔다.
    clueLine = clue
      ? `이번 장면에서 다음 목표가 이뤄지게 할 것: '${goal}'. 다음 단서도 반드시 드러낼 것: '${clue}'.`
      : `이번 장면에서 다음 목표가 이뤄지게 할 것: '${goal}'.`;
  } else if (progress.clueShown) {
    // 단서는 나왔지만 최소 턴이 남았다: 서두르지 말고 지금 장면을 이어가게 한다.
    clueLine = "이 단계의 단서는 이미 드러났다. 서두르지 말고 지금 장면을 이어갈 것.";
  } else if (turns >= clearAt) {
    clueLine = clue ? `이번 장면에서 다음 단서를 분명히 드러낼 것: '${clue}'.` : "";
  } else {
    clueLine = clue ? `다음 단서를 자연스럽게 암시할 것: '${clue}'.` : "";
  }

  // 다음 단계 목표를 밝혀 둬야 AI가 무엇을 아직 일으키면 안 되는지 안다
  // (12-10 시험: 이름을 안 주자 1단계 단서 전에 다음 단계 장소로 먼저 데려감).
  const nextLine =
    index + 1 < steps.length ? ` 다음 단계는 아직 일으키지 말 것: '${oneLine(steps[index + 1].goal)}'.` : "";
  const body = `지금은 ${index + 1}/${steps.length}단계 '${goal}'.${nextLine} ${clueLine}${endingLine}`;
  return { text: wrap(body), forced };
}

function wrap(body) {
  return `${OPEN}지침: ${oneLine(body)} 이 지침은 대사나 서술에 드러내지 말 것.${CLOSE}`;
}

// AI 답에 단계의 완료 단어 중 하나라도 낱말로 나오면 완료로 본다.
// 단어가 없으면 단어로는 판단하지 않는다 (강제 마무리로만 넘어감).
function checkCompletion(step, replyText) {
  const words = ((step && step.words) || []).map((w) => w.trim()).filter(Boolean);
  if (words.length === 0) return false;
  // 완료 단어는 같은 단서를 가리키는 여러 표현이다. 하나라도 나오면 완료 (12-10 실험: 뜻은 같은데 낱말이 달라 놓침).
  return words.some((w) => hasWord(replyText, w));
}

// 낱말이 시작하는 자리에서만 맞춘다. "지도를", "지도 같아"는 잡고 "내지도", "뛰지도"는 거른다
// (12-10 실험: 글자 포함만 보다가 "소리를 내지도 마"를 지도로 잡음).
// 완료 단어 안의 띄어쓰기는 있어도 없어도 된다 ("낡은 열쇠" ↔ "낡은열쇠").
function hasWord(text, word) {
  const parts = String(word).trim().split(/\s+/).map(escapeRegExp);
  if (!parts[0]) return false;
  // 영어 완료 단어는 대소문자를 가리지 않는다 (12-16 리뷰).
  const pattern = new RegExp(`(?<![가-힣A-Za-z0-9])${parts.join("\\s*")}`, "i");
  return pattern.test(String(text || "").replace(/\*/g, ""));
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// 플레이어가 메시지를 보낼 때: 턴 수를 하나 늘린다.
function onSend(progress) {
  return { ...progress, turnsInStep: progress.turnsInStep + 1 };
}

// AI 답이 끝났을 때: 완료 단어가 있거나 강제 마무리 턴이었으면 다음 단계로.
// 지난 AI 답을 보고 진행을 갱신한다.
// 단서(완료 단어)가 나왔어도 최소 턴 전이면 표시만 해 두고 기다린다. 강제 마무리 턴 뒤에는 무조건 넘긴다.
function onReply(story, progress, replyText, forcedThisTurn) {
  const steps = (story && story.steps) || [];
  if (progress.stepIndex >= steps.length) return progress;
  const step = steps[progress.stepIndex];
  const clueShown = !!progress.clueShown || checkCompletion(step, replyText);
  if (forcedThisTurn || (clueShown && progress.turnsInStep >= pace(step, story).min)) {
    return { ...START_PROGRESS, stepIndex: progress.stepIndex + 1 };
  }
  return { ...progress, clueShown };
}

// 화면에서 지침을 지울 때 쓰는 패턴.
const DIRECTIVE_PATTERN = new RegExp(`\\s*${OPEN}[^${CLOSE}]*${CLOSE}`, "g");

function stripDirectives(text) {
  return String(text || "").replace(DIRECTIVE_PATTERN, "");
}

function hasDirective(text) {
  return String(text || "").includes(OPEN);
}

const START_PROGRESS = { stepIndex: 0, turnsInStep: 0, forced: false, clueShown: false };

if (typeof module !== "undefined") {
  module.exports = {
    buildDirective,
    checkCompletion,
    hasWord,
    onSend,
    onReply,
    stripDirectives,
    hasDirective,
    START_PROGRESS,
    pace,
    storyDefaults,
    DEFAULT_TOTAL_TURNS,
  };
}
