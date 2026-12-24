// 道具の一覧。新しい道具を足すときは、js/tools/ にファイルを1つ作り、ここに1行足すだけ。
// 各ファイルは export function mount(root, app) { ...; return () => { /* 片づけ */ } } を持つ。
export const TOOLS = [
  {
    id: 'frame', icon: '🖼️', title: '撮影情報の枠',
    desc: '白・黒の枠に、カメラ・レンズ・絞り・シャッター・ISOを入れてSNS用の一枚に',
    load: () => import('./frame.js'),
  },
  {
    id: 'palette', icon: '🎨', title: '配色パレット',
    desc: '写真の主な5色を色の帯に。何枚か入れると自分の色の傾向も',
    load: () => import('./palette.js'),
  },
  {
    id: 'split', icon: '🏔️', title: '横長写真の分割',
    desc: 'インスタで横にスワイプするとつながる3〜5枚に切り分け',
    load: () => import('./split.js'),
  },
];
