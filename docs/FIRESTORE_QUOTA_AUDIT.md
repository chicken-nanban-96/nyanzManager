# にゃんまね ver.53 読み取り・自動処理の点検
基準: ver.52本番構成、ver.53修正候補（2026-12-28、実行コード c4e845679998afa59be3540efca2307714a8f910）。実際のFirebase使用量・GAS稼働トリガー・実データは未確認。FIRESTORE_QUOTA は429/RESOURCE_EXHAUSTEDを含む。日次無料枠の枯渇とは断定しない。

## 実行経路一覧（本番の通常UI・管理機能・旧API）
| 操作・起動条件 | データ取得 | 判断 |
|---|---|---|
| Google認証開始/完了、session.me/logout | 認証はGASプロパティ。初回画面のみFirestore。 | 維持。初回投影がquotaで拒否された直後の重複取得を削除。 |
| 初回ログイン、画面全体の更新 | 現在の全記録、添付メタ、通知、設定、旧下書き、気になることの状態履歴。操作台帳・通常編集履歴は含めない。 | 端末内の横断検索・一覧・カレンダーのため現在の投影1回を維持。自動全件更新や永続キャッシュは追加しない。 |
| 更新ボタン（世代一致） | head 1件。変更があれば現在の投影。 | 維持。 |
| ホーム、一覧、詳細、カレンダー、絞り込み、検索、検索履歴、資料一覧、通知一覧、設定表示、ICS/記録エクスポート | 端末メモリ。検索履歴は端末内。画像表示は下記。 | Firestore 0件。定期的な全件更新なし。 |
| 個別記録・一覧・検索API（record.get/list/page/searchPage） | 対象または種類・現在投影。 | UIは原則端末内。旧APIのページングは応答のみページ化する場合あり。 |
| 編集履歴（record.historyPage） | 対象の記録+head、対象の全履歴を取得後30件ずつ表示。 | 明示操作のみ。全DBではなく対象の履歴だけ。現形式でオフセットをサーバーへ移すだけでは読み取り削減にならない。履歴順インデックス・データ移行は追加しない。 |
| 診察、検査、予約、予定、気になること、自由メモ、薬、猫、病院、マスタ等の新規・編集 | 対象、必要マスタ、操作ID、設定、関連、添付メタ。変更行のみ一括コミット。 | 通常は全件取得なし。既存の世代・二重登録防止は維持。 |
| 気になること追記・編集、ソレンシア等の診察編集 | 通常編集の限定取得。 | 維持。 |
| お気に入り、順序、検索条件、外観、設定 | 設定と対象・必要マスタ。 | 維持。プロフィール画像変更は全体経路に落ちる可能性あり。 |
| タグ設定・統合・削除、関連付け・解除、特典利用、フォルダ・テンプレート削除、複製、記録移動 | 対象と種類単位・関係行。未対応条件では全体取得。 | 更新対象の整合性確認に必要な範囲を維持。対象型の完全な行集合と同じ世代の差分が検証でき、添付参照と気になることの状態履歴が変わらない場合、保存後の全体投影を省略。 |
| 予約/検査予定から記録作成、旧下書きの復旧、特殊な移行記録 | 複数記録を一括変更するため全体経路へ落ちる場合あり。 | 明示操作のみ。現行の一括確定・関連・履歴保存を維持するため限定処理の未対応ケースは全体経路を残す。タグ付き新規登録の通常ケースは記録＋タグ付与を一括で限定保存し、差分応答に変更済み。 |
| ゴミ箱一覧、削除、復元、完全削除 | 一覧は対象のみ。通常削除・復元は対象行のみ変更し、同世代なら画面へ差分を返す。完全削除は履歴・関連・原本参照・バックアップ確認。 | 完全削除の整合性確認は維持。通常削除・復元の差分を検証済み。世代不一致、旧クライアント、完全削除は全体投影を維持。 |
| 共有記録の更新通知 | 保存時に必要な通知を作成。 | 維持。定期処理を待たない。 |
| 通知既読・一括既読・通知設定 | 通知と設定。単独の通知設定取得は3件。 | 維持。通知履歴の全読込範囲は今後の改善候補。 |
| 予約・検査・期限・記念日・容量・バックアップ通知 | 旧15分間隔をJST朝8時台の日次に変更。同じ日は再取得しない。Native-v3の日次処理は通知候補と重複する通知だけを索引で照合。 | 修正。時刻の通知は日付単位に変更（当日朝に通知可能）。 |
| 添付の画像プレビュー（画面に入った時だけ） | 対象ID+head、派生キャッシュ。4件までバッチ。小画像は原本。 | 既存キャッシュ維持。quota時はフォールバック・残りの自動取得を停止。 |
| 動画・PDF・写真の原本を開く | 対象IDとhead。Drive原本取得。大きい原本は分割、各分割のメタ参照。 | 原本・権限・整合性維持。不要なストリーミング・変換なし。 |
| 添付追加・置換・撮影・保存確定 | 容量上限、仮登録、原本、確定時の参照。大容量は転送状態も保存。 | 維持。容量・機能上限の再確認は認証済み media.limits でFirestore読み書き0件。旧サーバーの場合のみ互換経路。 |
| 保存成功後の表示・通信エラー | 差分または現在投影。結果不明の場合は操作IDで照合。 | quota拒否済み投影は即時再読込しない。サーバー側も同一transport内の再要求を停止。 |
| 容量確認 | native-v3 head 1件+Drive容量。 | 明示操作または日次通知のみ。 |
| バックアップ状態・周期変更・要否確認 | GASプロパティ。 | 5分常駐を削除、JST朝9時台に1回。待機中Firestore読書き0件。月次30日を維持。 |
| 手動バックアップ要求・定期バックアップ本体 | 設定または要求がある時だけ全記録/履歴/原本を退避。続きは既存マニフェスト・レシート。 | 必要な全取得。実行中/要求中だけ5分継続。完了/停止時トリガー削除。 |
| 復元・ZIP・バックアップからのエクスポート | 明示操作で退避済みデータ・原本を読む。 | 維持。 |
| 旧移行、試験、名前整理、サムネイル一括生成 | owner専用・通常運用では不要。 | native運用では既知の旧トリガーを解除。データ・バックアップは削除しない。 |
| 競合一覧・操作照合・旧下書き・移行チェックポイント | 明示操作時のみ対象取得、必要に応じ現在投影。 | 失敗した保存の重複防止と既存データ復旧に必要。 |

## 実行数（100件・1,000件の模擬DBで実測）
ログ: Actions run 52038782614。以下はFirestore RESTの模擬ドキュメント読書き数、実際の請求値ではない。両件数で同値のものは共通。
| 処理 | 読取100件 | 読取1000件 | 書込 |
|---|---:|---:|---:|
| 初回投影 |122|1022|0|
| 個別取得 |2|2|0|
| 診察編集 |13|13|5|
| 検査新規/編集 |32/13|32/13|5|
| 自由メモ新規/編集 |29/10|29/10|5|
| 気になること追記/編集 |10|10|5|
| 設定保存 |8|8|3|
| お気に入り |9|9|3|
| 添付ありメモ新規/編集 |31/13|31/13|6|
| 添付差替/解除 |15/12|15/12|6/5|
| 旧方式の日次化前通知処理（同一fixture） |43|43|3|
| 操作再送 |9|9|0|

新規レコードの全種類ID衝突確認は約20件の追加読取を含む。データを壊さず一括保存するため現時点で維持。1000件でも通常保存の読み取りが増えないことを確認済み。全体投影の件数は記録・通知等の数に比例する。
## 運用上の未確認事項・保留判断
- 実プロジェクトの読み取り/書き込み/削除の実績、制限種別、現在のトリガー一覧、月次設定値は直接確認できていない。
- 本番での更新・GAS実行・実機試験は未実施。実測を伴わずに全問題解消とは扱わない。
- 全件投影や複合更新は残る。対象を端末に永続保存してログインを省略したり、履歴やデータを消したり、課金を追加したりはしない。
- 稼働中の既存バックアップがあれば継続する。停止中のバックアップは自動再開しない。

## 2026-12-28 追加の読み取り実測
試験済みコード: c4e845679998afa59be3540efca2307714a8f910
[添付・Firestore・ブラウザー回帰試験](https://github.com/chicken-nanban-96/nyanzManager/actions/runs/52200365603)
[全体回帰試験](https://github.com/chicken-nanban-96/nyanzManager/actions/runs/52200365614)
| 操作 | 100件 | 1000件 |
|---|---:|---:|
| 通常のゴミ箱削除 |10|10|
| 通常のゴミ箱復元 |10|10|
| 容量上限・対応機能の再確認 |0|0|
| タグ付き新規登録（1回の一括コミット）|53|53|
| 同じタグ付き登録の再送（書込0）|12|12|
| タグ設定 |15|15|
| メモ複製 |34|34|
| 関連付け |37|37|
| 関連解除 |13|13|
| 日次通知（前日バックアップ結果も含む、通知8件を生成）|19|19|

初回の現在投影、対象履歴、完全削除、明示バックアップ、限定処理に未対応の複合操作は残る。残存経路すべてが理論上最小IOという保証ではない。通常UIでの実測と、変更の安全性・頻度を踏まえて判断する。端末への永続保存、履歴削除、データ移行、追加課金は行わない。
配布版: nyanzManager-test の quota-maintenance-ver53 ブランチ、86718e1fe6a2fb9d3931c468f560128ef84b9b18。47ファイル全てのGit blob SHAとバイト数が一致。GAS更新後の既存トリガー再構成と実プロジェクトの使用量・iPhoneは未確認。公開mainは変更していない。

## ver.55 regression repair candidate
- Reinstates the omitted archive-original export manifest-only route and guarded owner-only retirement of known obsolete properties. Never removes files, records, authentication or backup/recovery properties.
- Timed reminders check one Firestore head each 15 minutes, scan indexed candidates only for changed generation, next due time or new day; no early day-only reminders. A quota/access failure backs off for one hour. Up to 96 head reads/day, no guarantee of exact minute or background iOS push. Daily backup remains.
- Direct binary original acquisition is separate from Drive iframe navigation. Requires explicit browser-owned Google Drive read-only OAuth consent (scope covers all Drive reads, code requests only app-authorized file IDs); no owner credentials, public ACL, token storage or silent fallback. Original remains unmodified. Existing GAS range path remains an explicit fallback. Actual Cloud Console consent configuration and iPhone transfer speed are not yet verified.

## ver.56 unified login candidate
- Removes the per-file GIS popup, its external script and obsolete account-reset action. The existing PKCE/nonce/signature verified login requests Drive read-only scope in the same Google authorization flow. A private GAS cache keyed by the authenticated app session holds only that user's short-lived access/refresh grant (maximum cache TTL six hours, never beyond the app session). No refresh grant in browser storage, Firestore or durable properties. Revalidate the app session before each grant request. On logout remove the grant; cache eviction, refusal or revoked authorization may require ordinary sign-in again. Google may display consent during ordinary login; no file-level consent. No background Drive access or owner's credential exposure.
- Real view and compact-delta metadata intentionally omit SHA-256; obtain missing checksum from authorized media.info before direct transfer. Preserve original verification and explicit slow fallback. No claim of live iPhone/Google consent verification from synthetic tests.
