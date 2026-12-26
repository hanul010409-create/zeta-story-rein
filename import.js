// 사이드 패널: 플롯 내용으로 AI용 프롬프트를 만들고, AI의 답(JSON)을 설계로 읽는다. 서버와 API 키를 쓰지 않는다.

function buildPrompt(plot) {
  return `아래 플롯으로 대화형 이야기의 단계를 설계해 줘.

규칙
- 단계는 3~5개, 순서대로 진행된다.
- goal: 그 단계에서 플레이어가 겪을 일. 이모지로 시작하고 80자 이내.
- clue: 화면에서 확인되는 사물이나 사건 하나.
- words: clue를 가리키는 짧은 낱말 2~3개. 첫 낱말은 clue의 이름 그대로(수첩에 표시됨).
- 나머지 낱말은 goal이나 플롯 설명에 이미 있는 말을 쓰지 마.
- "그림자", "문", "소리"처럼 소설에 흔히 나오는 낱말은 쓰지 마. 그 단서 없이도 통과돼.
- clue는 장소나 건물이 아니라 손에 잡히는 물건이나 인물로 정해.
- icon: clue를 나타내는 이모지 1개.
- endings: 결말 1~3개.
- 설명 없이 JSON만 출력해.

형식
{"endings":["..."],"totalTurns":40,"steps":[{"goal":"🏚 ...","clue":"...","words":["열쇠","쇳조각"],"icon":"🗝️"}]}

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
  return {
    design: {
      endings,
      totalTurns: total > 0 && total <= 999 ? total : undefined,
      steps: steps.map((s) => ({
        goal: str(s && s.goal),
        clue: str(s && s.clue),
        words: list(s && s.words).map(str).filter(Boolean),
        icon: Array.from(str(s && s.icon)).slice(0, 4).join(""),
      })),
    },
    errors: [],
  };
}

if (typeof module !== "undefined") {
  module.exports = { buildPrompt, parseDesign };
}
