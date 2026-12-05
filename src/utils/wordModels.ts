export interface WordPart {
  en: string
  zh: string
  color: string
  size: [number, number, number]
  place: [number, number, number]
  disappearsOnPlay?: boolean
  startOffset?: [number, number, number]
}

interface WordModel {
  en: string
  zh: string
  parts: WordPart[]
}

export const wordModels: Record<string, WordModel | undefined> = {
  extinguish: {
    en: 'The flame goes out when the candle is extinguished. The wick remains.',
    zh: '蜡烛被熄灭后，火焰消失，灯芯仍在。',
    parts: [
      { en: 'Candle', zh: '蜡烛', color: '#f5e6c8', size: [44, 62, 44], place: [0, 25, 0] },
      { en: 'Wick', zh: '灯芯', color: '#64748b', size: [5, 12, 5], place: [0, -11, 0] },
      { en: 'Outer flame', zh: '外焰', color: '#fb923c', size: [17, 25, 17], place: [0, -27, 0], disappearsOnPlay: true },
      { en: 'Flame tip', zh: '焰尖', color: '#fde047', size: [8, 12, 8], place: [2, -43, 0], disappearsOnPlay: true }
    ]
  },
  glue: {
    en: 'The yellow glue layer joins the blue and orange boards.',
    zh: '黄色胶层夹在蓝色和橙色木板之间，把两块木板粘在一起。',
    parts: [
      { en: 'Upper board', zh: '上方木板', color: '#38bdf8', size: [128, 13, 68], place: [0, -11, 0], startOffset: [0, -41, 0] },
      { en: 'Glue layer', zh: '胶层', color: '#facc15', size: [118, 9, 60], place: [0, 0, 0] },
      { en: 'Lower board', zh: '下方木板', color: '#fb923c', size: [128, 13, 68], place: [0, 11, 0], startOffset: [0, 34, 0] }
    ]
  },
  stool: {
    en: 'The seat rests on four legs. A stool usually has no back.',
    zh: '四条腿支撑凳面。凳子通常没有靠背。',
    parts: [
      { en: 'Seat', zh: '凳面', color: '#f59e0b', size: [104, 15, 76], place: [0, -33, 0], startOffset: [0, -25, 0] },
      ...([-1, 1] as const).flatMap(x => ([-1, 1] as const).map((z): WordPart => ({
        en: `Leg ${(x === 1 ? 2 : 0) + (z === 1 ? 2 : 1)}`, zh: `凳腿 ${(x === 1 ? 2 : 0) + (z === 1 ? 2 : 1)}`,
        color: z === 1 ? '#38bdf8' : '#34d399', size: [11, 66, 11], place: [x * 39, 7, z * 25]
      })))
    ]
  },
  bolt: {
    en: 'The bolt passes through both plates to hold them together.',
    zh: '螺栓穿过两块板，把它们固定在一起。',
    parts: [
      { en: 'Bolt head', zh: '螺栓头', color: '#fbbf24', size: [27, 11, 27], place: [0, -14, 0], startOffset: [0, -40, 0] },
      { en: 'Bolt shaft', zh: '螺杆', color: '#f59e0b', size: [11, 39, 11], place: [0, 7, 0], startOffset: [0, -40, 0] },
      { en: 'Upper plate', zh: '上方连接板', color: '#38bdf8', size: [115, 10, 52], place: [0, -3, 0] },
      { en: 'Lower plate', zh: '下方连接板', color: '#a78bfa', size: [115, 10, 52], place: [0, 7, 0] }
    ]
  },
  cornerstone: {
    en: 'The yellow block marks the corner where the two walls meet.',
    zh: '黄色基石位于两面墙交会的墙角。',
    parts: [
      { en: 'Cornerstone', zh: '基石', color: '#fbbf24', size: [36, 29, 36], place: [-37, 22, -18] },
      { en: 'First wall', zh: '第一面墙', color: '#38bdf8', size: [80, 50, 34], place: [21, 12, -18], startOffset: [25, 0, 0] },
      { en: 'Second wall', zh: '第二面墙', color: '#fb7185', size: [35, 50, 64], place: [-37, 12, 32], startOffset: [0, 0, 27] }
    ]
  },
  fraction: {
    en: 'One yellow piece out of four equal pieces is one quarter.',
    zh: '整体分成四等份，黄色的一份就是四分之一。',
    parts: [0, 1, 2, 3].map((i): WordPart => ({
      en: i === 0 ? 'One quarter' : `Piece ${i + 1}`, zh: i === 0 ? '四分之一' : `第 ${i + 1} 份`,
      color: i === 0 ? '#facc15' : '#38bdf8', size: [34, 22, 54], place: [(i - 1.5) * 37, 0, 0],
      startOffset: [0, i === 0 ? -43 : 0, 0]
    }))
  },
  soak: {
    en: 'The orange sponge goes into the blue water and absorbs it.',
    zh: '橙色海绵浸入蓝色水中并吸水。',
    parts: [
      { en: 'Sponge', zh: '海绵', color: '#fb923c', size: [63, 25, 38], place: [0, 13, 0], startOffset: [0, -65, 0] },
      { en: 'Water', zh: '水', color: '#38bdf8', size: [127, 22, 75], place: [0, 36, 0] },
      { en: 'Tray', zh: '托盘', color: '#64748b', size: [136, 9, 83], place: [0, 51, 0] }
    ]
  }
}
