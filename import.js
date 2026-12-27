// 사이드 패널: 플롯 내용으로 AI용 프롬프트를 만들고, AI의 답(JSON)을 설계로 읽는다. 서버와 API 키를 쓰지 않는다.

function buildPrompt(plot) {
  return `아래 플롯으로 대화형 이야기의 단계를 설계해 줘.

규칙
- 단계는 3~5개, 순서대로 진행된다.
- goal: 그 단계에서 플레이어가 겪을 일. 이모지로 시작하고 80자 이내.
- clue: 화면에서 확인되는 사물이나 사건 하나.
- words: clue를 가리키는 짧은 낱말 2~3개. 첫 낱말은 clue의 핵심 이름 한 단어(수첩에 표시됨). "황동 열쇠"가 아니라 "열쇠"처럼 띄어 쓰지 마.
- clue는 플롯 설명에 없는 새 물건으로 정하고, words의 낱말은 어느 goal에도 쓰지 마.
- "그림자", "문", "소리"처럼 소설에 흔히 나오는 낱말은 쓰지 마. 그 단서 없이도 통과돼.
- clue는 장소나 건물이 아니라 손에 잡히는 물건으로 정해. 눈빛, 손, 표정 같은 신체나 감정은 안 돼.
- 플레이어(유저)의 행동, 말, 감정은 정하지 마. 단서와 장면은 상대 캐릭터나 주변에서 일어나는 일로만 적어.
- icon: clue를 나타내는 이모지 1개.
- endings: 결말 1~3개.
- secret: 단서 2개를 모으면 열리는 숨은 장면과 보상 글.
  - clues: 조합할 단계 번호 2개. 마지막 단계는 고르지 마.
  - scene: 한 문장. 캐릭터가 조합한 물건으로 하는 "눈에 보이는 행동" 하나만 적어. 고백, 깨달음, 감정 변화는 쓰지 마.
  - title, diary: 플레이어가 아니라 상대 캐릭터가 자기 말투로 쓴 비밀 일기. 200~400자. 조합하지 않은 단서의 이름이나 결말은 쓰지 마.
- 설명 없이 JSON만 출력해.

형식
{"endings":["..."],"totalTurns":40,"steps":[{"goal":"🏚 ...","clue":"...","words":["열쇠","쇳조각"],"icon":"🗝️"}],"secret":{"clues":[1,2],"scene":"...","title":"...","diary":"..."}}

플롯
${plot}`;
}

// 반환: { design, errors }. 읽을 수 없으면 design은 null.
function parseDesign(text) {
  const fail = (message) => ({ design: null, errors: [message] });
  const source = String(text || "");
  let data;
  try {
    data = JSON.parse(source.slice(source.indexOf("{"), source.lastIndexOf("}") + 1));
  } catch {
    return fail("JSON을 읽지 못했어요. AI의 답 전체를 다시 붙여 넣어 주세요.");
  }
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const list = (v) => (Array.isArray(v) ? v : []);
  const steps = list(data && data.steps);
  const endings = list(data && data.endings).map(str).filter(Boolean);
  if (steps.length === 0) return fail("단계(steps)가 없어요.");
  if (steps.length > 8) return fail(`단계는 최대 8개예요. 지금 ${steps.length}개.`);
  if (endings.length > 3) return fail(`결말은 최대 3개예요. 지금 ${endings.length}개.`);
  const total = parseInt(data.totalTurns, 10);
  const secret = (data && data.secret) || {};
  const combo = new Set(list(secret.clues).map((n) => parseInt(n, 10)));
  return {
    design: {
      endings,
      totalTurns: total > 0 && total <= 999 ? total : undefined,
      secret: { scene: str(secret.scene), title: str(secret.title), diary: str(secret.diary) },
      steps: steps.map((s, i) => ({
        hidden: combo.has(i + 1),
        goal: str(s && s.goal),
        clue: str(s && s.clue),
        words: list(s && s.words).map(str).filter(Boolean),
        icon: Array.from(str(s && s.icon)).slice(0, 4).join(""),
      })),
    },
    errors: [],
  };
}

// 완료 단어와 보상 글에서 사람이 확인할 점을 찾는다. 막지 않고 알려 주기만 한다.
// (12-26 시험: AI가 만든 완료 단어에 단서 이름이 빠지고 "그림자" 같은 흔한 말이 들어 있었음)
const COMMON_WORDS = ["그림자", "문", "소리", "발소리", "목소리", "어둠", "바람", "불빛", "시선", "건물", "눈빛", "동공", "표정", "손", "손등", "손가락", "온기"];

function checkDesign(steps, plot, secret) {
  // 사이드 패널에서는 directive.js의 전역 함수, 테스트에서는 모듈을 쓴다.
  const has = typeof hasWord === "function" ? hasWord : require("./directive.js").hasWord;
  const messages = [];
  steps.forEach((s, i) => {
    const words = (s.words || []).map((w) => w.trim()).filter(Boolean);
    const at = `${i + 1}단계 완료 단어`;
    if (words.length && s.clue.trim() && !words.some((w) => has(s.clue, w))) {
      messages.push(`${at}: 단서 문장에 있는 말이 하나도 없어요. 단서가 나와도 놓칠 수 있어요.`);
    }
    words.forEach((w) => {
      if (/\s/.test(w)) messages.push(`${at} '${w}': 띄어 쓴 말이라 '${w.split(/\s+/).pop()}'만 나오면 놓쳐요. 한 단어로 줄여 주세요.`);
      const goalAt = steps.findIndex((x) => has(x.goal, w));
      if (COMMON_WORDS.includes(w)) messages.push(`${at} '${w}': 이야기에 흔히 나오는 말이라 단서 없이도 통과될 수 있어요.`);
      else if (goalAt !== -1) messages.push(`${at} '${w}': ${goalAt + 1}단계 목표에도 있어 단서 없이 통과될 수 있어요.`);
      else if (has(plot, w)) messages.push(`${at} '${w}': 플롯 설명에도 있어 단서 없이 통과될 수 있어요.`);
    });
    const reward = `${(secret && secret.title) || ""} ${(secret && secret.diary) || ""}`;
    const spoiler = s.hidden ? undefined : words.find((w) => has(reward, w));
    if (spoiler) messages.push(`보상 글에 조합하지 않은 ${i + 1}단계 단서 '${spoiler}'가 나와요. 미리 알려 주는 셈인지 확인해 주세요.`);
  });
  return messages;
}

if (typeof module !== "undefined") {
  module.exports = { buildPrompt, parseDesign, checkDesign };
}
