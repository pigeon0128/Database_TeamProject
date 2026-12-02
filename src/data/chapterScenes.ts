// 챕터별 선화·색칠용 이미지를 WebP로 최적화해 장면 데이터로 자동 구성한다.
// 파일명에 포함한 실제 크기를 읽어 다양한 가로·세로 비율을 왜곡 없이 표시한다.
import type { Scene } from "./scenes"
import { storyDrawingIds } from "./storyDrawingIds"

type ChapterScene = Scene & { chapter: string }
type SceneCopy = { title: string; line: string }

const lineartFiles = import.meta.glob(
  "../assets/story/chapters/*/lineart/*_lineart.webp",
  {
    eager: true,
    query: "?url",
    import: "default",
  },
) as Record<string, string>

const coloringFiles = import.meta.glob(
  "../assets/story/chapters/*/coloring/*_coloring.webp",
  {
    eager: true,
    query: "?url",
    import: "default",
  },
) as Record<string, string>

export const storyChapters = [
  { id: "special", label: "기존 장면", title: "도로랜드 이야기" },
  { id: "ch1-1", label: "CH 1-1", title: "도로랜드에서 온 초대장" },
  { id: "ch1-2", label: "CH 1-2", title: "사라진 지도 조각과 운전면허시험" },
  { id: "ch1-3", label: "CH 1-3", title: "출입금지 너머의 비밀" },
  { id: "ch2-2", label: "CH 2-2", title: "멈춰버린 하모니아" },
  { id: "ch2-3", label: "CH 2-3", title: "소리에도 생명이 있구나" },
  { id: "ch3-1", label: "CH 3-1", title: "밤에 나타난 파란 빛" },
  { id: "ch3-2", label: "CH 3-2", title: "기억의 틈" },
  { id: "ch3-3", label: "CH 3-3", title: "흩어진 부품들" },
] as const

const copy = (title: string, line: string): SceneCopy => ({ title, line })

// 키는 실제 이미지 파일에서 만든 장면 id다. 삭제 요청 장면은 이미지와 함께 이 목록에서도 제외한다.
const sceneCopyById: Record<string, SceneCopy> = {
  "ch1-1-scene-01": copy("의문의 초대장", "도로랜드에서 보낸 편지라고?!"),
  "ch1-1-scene-02": copy("설레는 출발", "우와, 정말 도로랜드로 가는 거야?!"),
  "ch1-1-scene-03": copy(
    "꿈의 테마파크 도착",
    "드디어 도착했다! 기념사진 찰칵!",
  ),
  "ch1-1-scene-04": copy(
    "반가운 환영",
    "도로랜드에 온 걸 진심으로 환영합니다!",
  ),
  "ch1-1-scene-05": copy("설레는 첫인사", "반갑습니다! 모험을 시작해 볼까요?"),
  "ch1-1-scene-06": copy(
    "모험의 시작",
    "자, 이제 신나는 도로랜드 탐험을 떠나자!",
  ),

  "ch1-2-scene-01-01": copy(
    "자연과 기술의 만남",
    "동물 친구들과 함께 도로랜드를 탐험해 보자!",
  ),
  "ch1-2-scene-02-03": copy(
    "친해지는 시간",
    "바니바니, 바니바니! 우리 금방 친해질 수 있겠어!",
  ),
  "ch1-2-scene-03-01": copy(
    "간판 뒤의 지도 조각",
    "잠깐만! 저기 간판 뒤에 지도 조각이 있어!",
  ),
  "ch1-2-scene-03-02": copy(
    "접시 뒤의 지도 조각",
    "여기에도 있었어! 접시 뒤에서 지도 조각을 찾았어!",
  ),
  "ch1-2-scene-04-01": copy(
    "도로카 조립 완료",
    "모바일 로봇 조립 완료! 이제 탐험 준비 끝!",
  ),
  "ch1-2-scene-05-01": copy(
    "첫 운전을 꿈꾸며",
    "도로카를 타고 멋지게 달려 봐야지!",
  ),
  "ch1-2-scene-05-02": copy(
    "아슬아슬한 코너",
    "끼이익—! 중심을 잘 잡고 코너를 통과하자!",
  ),
  "ch1-2-scene-05-03": copy("결승선을 향해", "좋았어! 마지막까지 힘차게 달려!"),
  "ch1-2-scene-07-01": copy(
    "탐험 역할 나누기",
    "운전과 관찰 역할을 나눠서 탐험을 시작하자!",
  ),
  "ch1-2-scene-08-01": copy(
    "동물 감지 구간",
    "앞에 동물 친구들이 나타날 수 있어. 속도를 줄이자!",
  ),
  "ch1-2-scene-08-02": copy(
    "동물 보호 정지 신호",
    "정지! 동물 친구들이 길을 건널 때까지 기다리자!",
  ),
  "ch1-2-scene-08-03": copy(
    "낮잠 자는 사자 가족",
    "쉿! 사자 가족이 낮잠을 자고 있어!",
  ),
  "ch1-2-scene-08-04": copy(
    "조심조심 통과하기",
    "사자들이 깨지 않도록 아주 조용히 지나가자!",
  ),
  "ch1-2-scene-08-05": copy(
    "숲속 친구들과 인사",
    "안녕, 숲속 친구들! 사파리 구경 정말 즐거웠어!",
  ),
  "ch1-2-scene-09-01": copy(
    "운전면허증 획득",
    "드디어 도로랜드 운전면허증을 땄어!",
  ),
  "ch1-2-scene-10-01": copy(
    "험난한 길도 거뜬히",
    "어떤 험한 길도 안전하게 달릴 수 있어! 다음 모험으로 출발!",
  ),

  "ch1-3-scene-01": copy(
    "낯선 단어 ‘NOSTALGIA’",
    "어? 전광판에 ‘NOSTALGIA’라는 낯선 단어가 떴어!",
  ),
  "ch1-3-scene-02": copy(
    "고된 수리 뒤의 휴식",
    "열심히 고쳤더니 너무 졸려… 잠깐만 쉬어 갈까?",
  ),
  "ch1-3-scene-03": copy(
    "긴급 출동",
    "도로랜드에 문제가 생겼어! 어서 확인하러 가자!",
  ),
  "ch1-3-scene-04": copy("출입금지 표지판", "어? 여긴 차로 들어갈 수 없어!"),
  "ch1-3-scene-06": copy(
    "오래된 창고",
    "숲속 깊숙한 곳에 낡고 오래된 창고가 있었네!",
  ),
  "ch1-3-scene-07": copy(
    "창고 속 수상한 물건들",
    "우와, 처음 보는 신기한 물건들이 가득해!",
  ),
  "ch1-3-scene-08": copy(
    "굳게 잠긴 비밀 상자",
    "이 상자 안에는 어떤 비밀이 들어 있을까?",
  ),
  "ch1-3-scene-09": copy(
    "톱니바퀴가 든 상자",
    "상자 안의 이 톱니바퀴는 어디에 쓰는 걸까?",
  ),
  "ch1-3-scene-11": copy("빛바랜 오래된 액자", "이 사진 속 사람들은 누구지?"),
  "ch1-3-scene-12": copy(
    "그림 뒤에 숨긴 조각",
    "어? 그림 뒤에 지도 조각이 숨겨져 있었네!",
  ),
  "ch1-3-scene-13": copy(
    "자일로에게 달려가자",
    "지도 조각을 모두 모았어! 빨리 자일로에게 보여 주자!",
  ),
  "ch1-3-scene-14": copy(
    "완성된 지도의 문양",
    "도로랜드에서는 본 적 없는 문양인데… 어디를 가리키는 걸까?",
  ),
  "ch1-3-scene-15": copy(
    "동굴 속 파란 불꽃",
    "어두운 동굴 안에서 네이티의 불빛이 반짝였어!",
  ),
  "ch1-3-scene-16": copy(
    "철창에 갇힌 동물들",
    "찾았다! 사라졌던 동물 친구들이 이곳에 갇혀 있었어!",
  ),
  "ch1-3-scene-17": copy(
    "동굴 깊은 곳으로 향하는 계단",
    "저 아래로 계단이 이어져 있어! 조심조심 내려가 보자!",
  ),
  "ch1-3-scene-18": copy(
    "덩굴에 가려진 입구",
    "입구에 새겨진 이 무늬는 대체 뭘까?",
  ),
  "ch1-3-scene-19": copy(
    "봉인된 낡은 일기장",
    "이 깊은 곳에 왜 이런 일기장이 있는 거지?",
  ),

  "ch2-2-scene-01": copy(
    "멈춰 버린 하모니아",
    "하모니아가 멈췄어! 먼저 동물 친구들을 안전한 곳으로 옮기자!",
  ),
  "ch2-2-scene-02": copy(
    "범인을 찾아라",
    "하모니아를 망가뜨린 범인을 찾아보자!",
  ),
  "ch2-2-scene-03": copy(
    "사라진 악보",
    "악보가 없으면 하모니아를 움직일 수 없어. 어서 찾아야 해!",
  ),
  "ch2-2-scene-04": copy(
    "하모니아 긴급 수리",
    "렌치를 꽉 조여서 톱니바퀴가 다시 맞물리게 하자!",
  ),
  "ch2-2-scene-05": copy(
    "되살아난 하모니아의 선율",
    "해냈어! 아름다운 음악과 함께 도로랜드가 다시 움직여!",
  ),

  "ch2-3-scene-01": copy(
    "새 노래 만들기",
    "우리가 만든 리듬을 컴퓨터에 입력해 보자!",
  ),
  "ch2-3-scene-02": copy(
    "하모니아 콩쿠르",
    "제1회 하모니아 콩쿠르를 시작하겠습니다!",
  ),
  "ch2-3-scene-03": copy(
    "스튜디오의 작은 기적",
    "우와, 정말 멋진 곡이에요. 도로랜드에 딱 어울리네요!",
  ),
  "ch2-3-scene-04": copy(
    "새로운 선율의 탄생",
    "우리의 마음이 담긴 새로운 노래가 완성됐어!",
  ),
  "ch2-3-scene-05": copy(
    "돌아온 도로랜드의 활기",
    "친구들이 모두 돌아왔어! 도로랜드가 다시 활기를 되찾았어!",
  ),
  "ch2-3-scene-06": copy(
    "생명을 얻은 회전목마",
    "오선지를 따라 흐르는 선율에 맞춰 회전목마도 다시 춤을 춰!",
  ),

  "ch3-1-scene-01": copy(
    "하모니아 정기 점검",
    "하모니아가 잘 작동하는지 꼼꼼하게 살펴보자!",
  ),
  "ch3-1-scene-02": copy(
    "다시 울리는 하모니아",
    "도로랜드에 하모니아의 노래가 다시 울려 퍼졌어!",
  ),
  "ch3-1-scene-03": copy(
    "밤길의 파란 불꽃",
    "캄캄한 밤길에 신비한 파란 불꽃이 나타났어!",
  ),
  "ch3-1-scene-04": copy(
    "곳곳에 나타난 네이티",
    "네이티들이 도로랜드 곳곳에 숨어 있어!",
  ),
  "ch3-1-scene-05": copy(
    "회전목마 위의 큐브",
    "회전목마 주변에 파란 큐브들이 둥둥 떠다녀!",
  ),
  "ch3-1-scene-06": copy(
    "공중에 떠오른 큐브",
    "공중에 떠 있는 이 큐브는 대체 무엇일까?",
  ),

  "ch3-2-scene-01": copy(
    "큐브 조사 시작",
    "이 큐브가 어디에서 왔는지 자세히 조사해 보자!",
  ),
  "ch3-2-scene-02": copy(
    "큐브 속 평화로운 마을",
    "요정들인가? 모두 정말 행복해 보여!",
  ),
  "ch3-2-scene-03": copy(
    "큐브 속 쫓겨나는 사람들",
    "숲을 개발하려는 사람들이 원주민들을 내보내고 있어!",
  ),
  "ch3-2-scene-05": copy(
    "큐브에 붙잡힌 리코",
    "손이 떨어지지 않아! 이 큐브가 나를 붙잡고 있어!",
  ),
  "ch3-2-scene-06": copy(
    "조사팀의 긴급 통제",
    "이 주변은 위험합니다! 조사팀의 안내에 따라 물러나 주세요!",
  ),

  "ch3-3-scene-01": copy(
    "흩어진 공구와 부품",
    "도로랜드 곳곳에 공구와 부품들이 흩어져 있어!",
  ),
  "ch3-3-scene-03a": copy(
    "부품 수거 작전",
    "하나도 빠뜨리지 말고 모으자! 먼저 톱니바퀴부터!",
  ),
  "ch3-3-scene-04": copy(
    "막막해진 제로",
    "이 많은 부품을 언제 다 조립하지… 정말 막막하네.",
  ),
  "ch3-3-scene-05": copy(
    "자일로에게 도움 요청",
    "자일로! 이 부품들을 조립하는 것 좀 도와주실 수 있나요?",
  ),
  "ch3-3-scene-06": copy(
    "함께 만드는 로봇",
    "힘을 합쳐 부품들을 하나씩 조립해 보자!",
  ),
}

const chapterOrder = new Map<string, number>(
  storyChapters.map((chapter, index) => [chapter.id, index]),
)
const filePattern =
  /\/chapters\/([^/]+)\/lineart\/(.+)__(\d+)x(\d+)_lineart\.webp$/

const parsedScenes: ChapterScene[] = Object.entries(lineartFiles)
  .map(([path, guide]) => {
    const match = filePattern.exec(path)
    if (!match) throw new Error(`챕터 장면 파일 이름을 읽을 수 없어요: ${path}`)
    const [, chapter, base, width, height] = match
    const colorPath = path
      .replace("/lineart/", "/coloring/")
      .replace("_lineart.webp", "_coloring.webp")
    const example = coloringFiles[colorPath]
    if (!example) throw new Error(`색칠용 장면을 찾을 수 없어요: ${colorPath}`)

    const id = base.startsWith(`${chapter}-`) ? base : `${chapter}-${base}`
    const sceneCopy = sceneCopyById[id]
    if (!sceneCopy) throw new Error(`장면 제목과 문장을 찾을 수 없어요: ${id}`)

    return {
      id,
      chapter,
      title: sceneCopy.title,
      line: sceneCopy.line,
      guide,
      example,
      width: Number(width),
      height: Number(height),
      scoreExclude: [],
      backgroundRegions: [],
    }
  })
  .sort((a, b) => {
    const chapterDifference =
      (chapterOrder.get(a.chapter) ?? 99) - (chapterOrder.get(b.chapter) ?? 99)
    return (
      chapterDifference || a.id.localeCompare(b.id, "ko", { numeric: true })
    )
  })

const sceneCountByChapter = new Map<string, number>()

export const chapterScenes: ChapterScene[] = parsedScenes.map((scene) => {
  const sceneNumber = (sceneCountByChapter.get(scene.chapter) ?? 0) + 1
  sceneCountByChapter.set(scene.chapter, sceneNumber)
  return {
    ...scene,
    drawingId: storyDrawingIds.get(scene.id),
    title: `장면 ${String(sceneNumber).padStart(2, "0")}: ${scene.title}`,
  }
})
