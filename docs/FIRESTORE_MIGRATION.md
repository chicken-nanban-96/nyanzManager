# Firestore移行 ①〜④ 開発候補（2026-12-25）
対象ブランチ: firestore-migration-20261225。main、既存GAS、既存Drive、公開URL、実データは変更しない。
## ① 方針
- Firestore Standard / Native、独立プロジェクト・名前空間。無料枠内、課金なし、サービスアカウント鍵なし。GASの実行者OAuthとIAMのみ、クライアントに直接Firestore権限を与えない。試験済み nyanz-lab-* は本体保存先に使わない。実プロジェクト作成と権限設定は所有者操作時にまとめる。
- 現行API v1・認証・業務モデル・ID・revision・設定・通知・操作台帳を保持。既存schema8 journalの独立不変JSONをFirestoreに載せ替える第一候補。内容SHAの文書ID、64Ki UTF16単位の分割、最大2MiB論理オブジェクト、Firestoreの1MiB文書制限に余裕を持つ。小さいオブジェクトは1文書。HEADをupdateTime前提条件で原子的に更新、初期化マーカーを同一commit。中途半端な文書はHEADに公開しない。既存recordGraph索引・履歴索引・view packは継承する。現時点ではレコードIDをFirestore document IDに直結する最適化は未実装。実測で評価し必要なら直接record storeに移行する。
- Firestore string field valueはインデックス除外が必要（設定候補、未適用）。既存Drive原本のID/サイズ/SHA/認可は保持。認証、staging、サムネイル、原本の処理はDrive側の既存portに残す。Firestoreには原本バイトを入れない。別ユーザーの下書き・操作台帳は既存認可を通す。
- 本番切替は独立バックアップ・全項目一致・API実機・復元・性能ゲートが揃うまで禁止。FirestoreとDriveのHEADを暗黙にフォールバックさせない。切り戻しは新規更新も退避して照合し旧世代へ明示的に戻す。Firestoreへ書込み後の単純な旧GAS復帰は禁止。
## ②③④ 第一実装
- REST transport、専用journal port、server-runtimeの任意journalPort注入、synthetic candidate factoryを追加。既存のDrive portをデフォルトに維持。
- 既存APIの認証・参照・診察/自由メモ/検査のCRUD・履歴・二重登録・競合・原本参照を実既存モデルで合成確認する候補。
- 既存本番用GASに接続するスイッチ、実GAS実行、添付の新規stagingから確定までの追加回帰、全機能のFirestore経由回帰、直接ID検索の最適化は未完。⑤⑥のバックアップ・移行は別段階。ここでは本番切替をしない。
- 原本をDriveから取得しているため、実機の添付速度は別途測定。今回の合成試験を実性能として扱わない。

## 所有者向け候補（まだ実行しない）
`scripts/build-firestore-candidate.mjs` は新規の独立したGASの所有者専用合成試験バンドルを生成する。既存の認証・staging・原本の14項目smokeをFirestore journalに接続する。別GCPプロジェクト・新規非公開Drive root・未使用namespaceを必須とし、認証と原本はDrive、journalのみFirestore。HTTP入口なし。既存本番への適用方法ではない。実際のGAS権限・API速度・無料枠・索引除外は未検証。

## 追加の業務回帰
既存commandChecksを保存backend差替えで再利用し、全業務操作・失敗注入をFirestore模擬REST上で再検証する。既存の認証済みAPI回帰にはネイティブDrive原本のstaging、別実行、下書きの本人限定、共有確定、ゴミ箱・復元を追加。合成テストであり実環境未検証。

## 無料枠と保存容量の制約
公式仕様 (https://firebase.google.com/docs/firestore/quotas?hl=ja) 無料1GiB、5万読取/2万書込/2万削除/日、10GiB送信/月。文書上限1MiB。今回のJSON field valueは検索に使わないため単一フィールド索引から除外する（https://firebase.google.com/docs/firestore/best-practices?hl=ja）。データの増加に伴う旧不変blobの累積は将来の容量警告・回収対象。到達可能性、最新/退避世代、途中の未完了処理の参照を照合し、独立バックアップ確認前は物理削除しない。無料枠の実使用量と実速度は別の受入ゲートであり未確認。
