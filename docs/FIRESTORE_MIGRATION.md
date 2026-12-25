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

## ⑤⑥ 汎用JSON・移行の第一実装
- 独立した論理アーカイブを追加。domain/medical/notes/notifications/drafts の通常JSON、manifest（全項目SHA、原本メタ情報）、原本をSHA+拡張子で保持。元Firestoreを使わず復元可能。完了前はインポート拒否、別runで古い完了世代を維持、変更なし原本は再利用。各論理JSONは16MiBまで。超過は停止し、分割形式は要追加。原本は24MiBまで、全原本2GiB/10000件（既存アプリの上限を維持）。
- captureStepは開始時snapshotと到達可能な原本refを固定、1ステップ最大20原本、既存コピーとSHA照合、完了マーカーを別保存。verifyStepは全原本を分割再照合。通常操作中も元の不変原本を読む。完全削除/物理整理はバックアップ中禁止にする本番ゲートが必要。GASのトリガー・UI管理API・容量表示・CSVは次の接続作業。
- full/selected restoreは新しい空のnamespace・Drive保存先へ既存initializeStepを使用。既存の選択復元の依存マスタ追跡を継承（選択時の操作台帳/個人下書きなどは対象外）。Firestoreの復元進捗は専用restore-stage文書にCASで保持、通常のDrive添付stageと分離。
- migrateは元HEADと完成済み論理バックアップのSHAを照合し、同じDrive原本のraw参照を検証し再利用。移行先HEADは新規namespaceにのみ作成し、元HEAD・原本は変更せず、完了時の全項目・原本参照照合を行う。切替操作なし。元HEADが変われば停止。元データは未操作。移行前バックアップの全原本検証を実行する運用ゲートは別途必須。

- 追加: 全原本の再照合済みreceiptをmanifest hashに結び付け、未検証のバックアップからの移行は拒否する。順不同の検証でも未照合原本を飛ばせない。CSVの全記録出力（閲覧・加工用、JSONバックアップの代替ではない）を追加。GASのスケジューラと画面への接続は未実施。

## ⑦ 実環境試験準備: 通信まとめ処理
Firestore側のみ、既存journalのpublishIndex内で未確定の不変JSONをバッファし、HEAD確定前に実RESTのbatchGet/commit/readbackで全件照合。ロック内の一時キャッシュのみ、失敗時にHEADを切り替えない。full graph読取も文書参照をまとめて取得する。Drive既定経路は変更しない。実測で性能ゲート判定が必要。

## ⑦ 所有者実環境リハーサル（候補）
- 新規スタンドアロンGASのみ。既存の検証用GCP nyanz-lab-* も明示指定で利用可能だが独立namespaceに限定し、既存ラボのGAS/データを使わない。Firestore本番用プロジェクトは別。スクリプトプロパティ NYANZ_FS_REHEARSAL_PROJECT に検証プロジェクトIDを指定。startNyanzFirestoreRehearsal で専用フォルダ・独立namespaceを作成し1分トリガーを設定。statusNyanzFirestoreRehearsal で結果。エラー時停止、再実行は同じstateから。実GASで未実施。
- 100/1000件の架空診察記録＋既存モデルの架空マスタを使う。Drive退避、検証、Firestore移行、view.load、詳細、診察更新、メモ新規/更新。100件ケースのみ約1MiB PDFを実際のAPIでアップロード・添付保存・別ユーザー取得・SHA検証、Firestoreから汎用JSON退避、全件/選択復元。通常ユーザー認証には架空セッションを使用。OAuth本人ログイン・iPhone UI性能は別途。合成テストの時間は実性能ではない。
- quotaは実API要求単位で保守的に日次30,000読取/12,000書込を予約。既存ラボ等の消費量は把握不可、超過時に再開を促す。課金・既存の設定を変更しない。プロパティへの予約書込も試験時間に含む。完了はphase=done。元データを消さない。定期バックアップ画面接続、本番切替のゲートは未実装。

## ⑦ バックアップAPI互換候補
- 既存ZIPダウンロード、復元一覧・プレビューに対応する論理アーカイブ読取メソッドを追加。バックアップ世代番号、全体・原本SHA、既存ページ形式を維持。
- 手動依頼、定期設定、進捗、完了履歴、失敗時停止・再開、失敗した処理の放棄（ファイル削除なし）、復元計画の受付、完全削除ガードを備える独立コントローラを追加。既存APIの認可を前提にし、保存層/アーカイブ処理中に管理状態の物理ロックを保持しない。現時点はモジュール単体候補。実際の本番GAS・管理画面への配線、物理整理、容量表示、実環境性能確認は未完了。

## 2026-12-25 性能リハーサル結果と方針変更
- 実GAS 100件: view 6.861s、detail 4.147s、visit update 8.427s、note create 19.742s、note update 27.126s。1000件: view 10.183s、detail 4.170s、visit update 12.269s。採用不可。従来graph/immutable blobのFirestore載せ替えを本番候補から除外。既存の試験結果は保持。
- 新候補 native-firestore-*: stable doc IDによる記録単位の保存、履歴/操作結果/通知/設定/原本参照も別文書。既存業務検証を維持し、変更文書のみFirestore atomic commit。通常保存で旧HEAD graph、分割blob、SHA bucketを作らない。順序は疎なorderで保持。詳細は直接batchGet、全体はnative query。現時点は第一実装、実測前。本番・旧試験領域には触れない。

- 新方式の実装で旧分割blobを一切呼ばないこと、100/1000件の記録の通常編集を1 atomic commitにすることを試験対象とした。通常の全件表示は履歴・操作台帳・競合本文を除外（気になることの状態履歴のみ含む）。既存業務検証のため更新時に現在の論理状態を一括取得するが、保存するのは差分だけ。実GAS速度は未測定。

- 既存リハーサルGASの設定を再利用する100件の短縮性能試験を追加。新規プロジェクト不要。新しいnative namespaceと架空Drive rootのみ自動生成。過去の結果を保持。実GAS計測は全件取得、詳細、診察更新、メモ作成・更新のみ。長時間の移行・原本・復元試験を先に繰り返さない。旧分割経路は通常の記録保存で使用しない。delta前後も同一requestの全体読取を再利用。GASの速度ゲートは実測後。本番接続なし。

## 2026-12-25 21:23 JST Native V2実GAS短縮性能試験（100件）
所有者が隔離リハーサルGASで実行したスクリーンショットの結果。ソース b0e3095d5f89bd12c43af836588f9d554943a872。complete=true、error=null、seed/view/detail/visitUpdate/noteCreate/noteUpdate 全項目 true。GAS実行全体15.607秒（準備・初期化を含む）。各操作は1回測定。

| 操作 | 旧候補実測 ms | Native V2実測 ms | Firestore読取文書 | 書込文書 | HTTP ms |
|---|---:|---:|---:|---:|---:|
| view | 6861 | 1008 | 122 | 0 | 335 |
| detail | 4147 | 885 | 2 | 0 | 232 |
| visitUpdate | 8427 | 1361 | 13 | 5 | 692 |
| noteCreate | 19742 | 1499 | 29 | 5 | 864 |
| noteUpdate | 27126 | 2144 | 10 | 5 | 1453 |

初期化2679ms（2読取、152書込、HTTP1849ms）。通常3操作は各1 atomic commit。100件の暫定性能目標（一覧3秒、詳細2秒、各保存3秒以内）を単回の実GAS試験では達成。旧候補の測定と試験方式・通信条件の差は残る。1000件実測、反復測定、実iPhoneネットワーク/描画、実認証、添付、残りの複合処理、移行/復元、本番接続・切替は未確認。現行公開環境と実データは変更していない。既存V2結果を上書きせず、次の規模の試験は新規隔離チェックポイントで行う。

## 2026-12-25 21:30 JST Native V3実GAS短縮性能試験（1000件）
所有者の実行ログ画像による確認。ソース 40be86ba446ca53a854629cfe179bfedc8fc212e。complete=true、error=null、全6チェック true。初期登録1051/1051文書、seed累積44135ms（トリガー間隔除外、1083読取/1068書込/HTTP24937ms）。

| 操作 | 100件 V2 ms | 1000件 V3 ms | 読取文書 | 書込文書 | HTTP ms |
|---|---:|---:|---:|---:|---:|
| view | 1008 | 1866 | 1022 | 0 | 711 |
| detail | 885 | 1192 | 2 | 0 | 205 |
| visitUpdate | 1361 | 1406 | 13 | 5 | 553 |
| noteCreate | 1499 | 1504 | 29 | 5 | 736 |
| noteUpdate | 2144 | 1341 | 10 | 5 | 573 |

全5操作が暫定目標内。詳細・通常保存の文書数は100件と同じ。viewは現行全件投影を取得するため増加。単回測定のため分散・同時操作・端末表示・実認証・添付・複合処理は未確認。次は実原本の新規添付/更新/取得と認証・画面計測を優先。100件と1000件の独立したチェックポイント・データは保持。本番切替未実施。

## 2026-12-25 21:42 JST Native V3 attachment trial (1000 visits)
Owner GAS screenshot, source 4b42e36103adc0b807d5801958d9949f744408ed. All 9 checks true, complete=true, error=null; both PDF thumbnails AVAILABLE. Single sample, synthetic PDFs; client network/rendering and file preparation excluded.

| Phase | ms | Firestore reads | writes | HTTP ms |
|---|---:|---:|---:|---:|
| upload1 | 7150 | 1 | 0 | 248 |
| noteCreate | 6639 | 31 | 6 | 1151 |
| read1 | 2563 | 2 | 0 | 209 |
| thumb1 | 1612 | 2 | 0 | 213 |
| upload5 | 14576 | 2 | 0 | 230 |
| noteReplace | 15438 | 13 | 6 | 2219 |
| read5 | 19237 | 2 | 0 | 1042 |
| thumb5 | 1825 | 2 | 0 | 251 |
| historyOriginal | 4573 | 2 | 0 | 207 |
| visitAttach | 5421 | 1084 | 6 | 2139 |

Functional success, performance not accepted. 1MiB upload+new note 13789ms; 5MiB upload+replacement 30014ms. Most elapsed time is outside Firestore HTTP; investigate Drive I/O, repeated byte materialization/hash/base64. Existing committed attachment reused on visit triggers full path (1084 reads); investigate separately. Preserve access, integrity and history guarantees. Actual HTTP web app, images/video, repeated trials and live migration remain unverified.

## 2026-12-25 21:55 JST Native attachment V2 (1000 visits, everyday workflow)
Owner GAS screenshot, source e8de41197b5ab06753c68697a5e142f574858f5f. complete=true, error=null, all checks true; both thumbnails AVAILABLE. Single samples; client network/rendering and file preparation excluded. Reuses V3 synthetic namespace with prior trial files, so inventory and operation shapes differ from V1.

| Phase | ms | Firestore reads | writes | HTTP ms |
|---|---:|---:|---:|---:|
| upload1 | 8935 | 3 | 0 | 241 |
| noteCreate | 5250 | 32 | 6 | 1116 |
| read1 | 2846 | 2 | 0 | 209 |
| thumb1 | 1515 | 2 | 0 | 225 |
| noteBody | 1591 | 11 | 5 | 795 |
| uploadAdd | 7957 | 4 | 0 | 195 |
| noteAdd | 4878 | 15 | 6 | 838 |
| upload5 | 22395 | 5 | 0 | 200 |
| noteReplace | 11344 | 17 | 6 | 1247 |
| read5 | 13360 | 2 | 0 | 232 |
| thumb5 | 2866 | 2 | 0 | 1024 |
| historyOriginal | 3645 | 2 | 0 | 199 |
| noteRemove | 1638 | 12 | 5 | 899 |
| uploadVisit | 9732 | 6 | 0 | 209 |
| visitAttach | 12836 | 19 | 6 | 1012 |

Functionality passes; ordinary text update/removal with existing attachment fast, new upload+save remains slow (1MiB note 14185ms, addition 12835ms, 5MiB replacement 33739ms, 1MiB visit 22568ms). Distinct newly uploaded attachment on visit takes bounded 19 reads, not the previous cross-record reuse case. Cross-record reuse optimization excluded per owner. Next: instrument Drive operations, SHA, base64, JSON serialization and naming individually before choosing further changes. Keep original integrity/access checks. Single-run variance and differing attachment inventories prevent causal timing claims. No production deployment.

## 2026-12-25 22:05 JST Native attachment profiler V1 (1000 visits)
Owner GAS screenshot, source ff6f3e50bb5ef6ec9674055bc860dbeeb1a634e6. complete=true, error=null. Synthetic 1 and 5 MiB PDF, one sample each. Measured totals exclude client preparation/verification and actual HTTP/browser network/rendering. 

| phase | total ms | Firestore ms | SHA calls/ms (reported) | Drive createBinary ms | Drive readBinary ms | Drive file metadata calls/ms | Base64 ms |
|---|---:|---:|---|---:|---:|---|---:|
| upload1 | 10178 | 278 | 3/2120 | 2604 | 730 | 1/798 | 414 decode |
| save1 | 6793 | 1490 | 1/702 | 0 | 760 | 4/2435 | 0 |
| read1 | 3616 | 206 | 2/1484* | 0 | 590 | 1/629 | 737 encode |
| upload5 | 27056 | 223 | 3/11574 | 6246 | 2011 | 1/706 | 2089 decode |
| save5 | 18864 | 3030 | 1/7223 | 0 | 3355 | 4/3179 | 0 |
| read5 | 20509 | 414 | 2/13782* | 0 | 3333 | 1/714 | 8140 encode |

*Profiler defect: parts shallow copy retains mutable [calls,ms] arrays; post-timing client SHA verification mutates the read hash entry, so reported read hash times include extra work outside total. Deep-copy arrays before returning from measure; use upload/save timing for SHA priority. Upload performs three hashes, two of input and one readback. Preserve independent readback verification but remove redundant input digest at a validated internal boundary. Benchmark alternative byte conversion paths for Apps Script SHA/base64 against identical bytes (including 0x80..0xff); do not assume native typed array support. Drive metadata retrieval and creation next; do not relax owner/access/integrity checks. No live deployment.

## Household simplification implementation summary
2026-12-25: DB-only Drive access removed, session token hashing once and touch throttled, redundant original metadata and rename readback removed, pre-update full projection removed for compact native client, Drive checksum path with fallback, Firestore staging manifest, native-v3 atomic quota and counts without per-row digest, actual-revision conflict rejection and current projection refresh, unchanged-save no-op and local per-actor recent search history. Existing history and operation receipt data remain exact for real mutations; saved search conditions remain synchronized. The new head no longer provides a separate cryptographic baseline for every live document; backup hashes and strict restore verification remain. No data removal, live deployment, or GAS owner action taken. Combined V5 rehearsal is the next actual GAS gate, not a claim of live speed. Keep legacy binaries until a verified migration and explicit retirement; no rollback into a v3 namespace using old code.
