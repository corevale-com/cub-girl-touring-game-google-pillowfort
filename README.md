# 原付女子 Pillowfort版 (Cub Girl Touring Game)

Google Labs の AI ゲーム制作ツール Pillowfort を使用して制作した、森と温泉をめぐる、こぐまの小さなバイク旅をテーマにした3Dツーリングゲームです。

金のどんぐりを集めてバイクを強化しながら、気ままなドライブを楽しめます。

## 🎮 プレイする
- ブラウザからすぐに遊べます。
- [▶ プレイ](https://corevale-com.github.io/cub-girl-touring-game-google-pillowfort/)


## ✨ 概要 (Overview)
- 気ままな3Dツーリング：木漏れ日の森や変化する天候（晴れ・雨など）の中をバイクで駆け抜けます。
- タイヤのアップグレード：道中で集めた「金のどんぐり」を使ってタイヤを強化できます（例：レインタイヤに強化すると雨や水たまりの滑りを軽減）。
- 休憩と回復スポット：
  - ⛽ 休憩所：燃料の給油と、集めたどんぐりのお届けができます。
  - ♨ 露天温泉：旅の途中で「げんき」を回復できます。
- 森の生き物とのふれあい：道端にいるハリネズミに気をつけながら、ベルを鳴らしてやさしく合図を送れます。

## 🕹️ 操作方法
- キー / 操作	アクション
- `W` / `A` / `S` / `D` または `矢印キー`
	アクセル・ブレーキ・ハンドル操作
マウス左ドラッグ
- カメラ視点の移動
- Space：ベルを鳴らす（ハリネズミへの合図など）
- U：タイヤの強化（金のどんぐりを消費）

## 📁 ディレクトリ構成 (Project Structure)
Google Pillowfort のエクスポート機能により書き出されたプロジェクトファイルで構成されています。
```text
river-sweep-boat-game-google-pillowfort/
├── assets/       # 画像・音声などのゲーム内アセット
├── dist/         # ビルド済みファイル
├── pillowfort/   # Google Pillowfort 関連のメタデータ・設定ファイル
├── scripts/      # ビルドや補助用のスクリプト
├── src/          # ゲームのソースコード
├── index.html    # エントリーポイントとなる HTML ファイル
└── LICENSES.txt  # ライセンス表記
```

## 🛠️ 制作ツール (Built With)
- [Google Pillowfort](https://labs.google.com/pillowfort/about) (Google Labs)
