# Nyanz Manager データ設計書 v0.1

2026年12月21日｜設計案・実装前｜Google Drive JSON方式

## 1. 目的・前提

要件定義書 v0.2（F01〜F27）、画面設計書 v0.1、技術調査書 v0.3、アーキテクチャ設計書 v0.1 に基づく論理・物理データ設計。既存の画面・機能要件は維持する。SupabaseのDB／Storageを、専用Google Drive上のJSONとバイナリ原本へ読み替える。GitHubはプログラム・設計書用で、実データを保存しない。GASは認可・更新・原本転送を担当する。専用アカウント所有、利用者の個人Drive容量は使わない。

本書のフィールド名・分割・制約・初期値は詳細設計案であり、未決要件を確定させるものではない。本番認証、独立自動バックアップ、Push、実データ移行、長期セッションは未検証。ユーザーの承認なしに機能を削除しない。実装・デプロイ・外部設定変更は今回行わない。

## 2. 共通仕様

### 2.1 型・表記

| 型 | 意味・制約 |
|---|---|
| ID | サーバーで検証するUUID文字列。不変、猫名・日付・ファイル名から生成しない |
| string / bool / integer | JSON文字列／真偽値／安全な整数。空文字とnullを区別 |
| timestamp | UTCのISO 8601（例 2026-12-21T03:00:00Z）。監査時刻はサーバー採番 |
| date | YYYY-MM-DD。日付のみ。実在日を検証、UTC変換しない |
| PartialDate | {value, precision, estimated, originalText?}。precision=day/month/year/unknown。unknown時value=null。推定や原文の疑問符を保持 |
| LocalDateTime | {date,time,timeZone}。日付＋HH:mm（24時間・1分単位）＋Asia/Tokyo。予約は全要素必須 |
| Ref | {type,id}。列挙されたレコード種類とIDの組。任意のDrive IDやURLを許可しない |
| CatScope | {mode,catIds}。mode=selected/all/none。selectedは1件以上の重複なしID、all/noneは空配列。allは現在の全猫を対象とする案（履歴の対象固定要否は未決） |
| RichDoc | 第5節のエディターJSON。空文書は有効、入力必須とは限らない |
| AttachmentUse | 第5節の添付参照。原本IDと配置情報を分離 |
| rank | 並べ替え用整数。再採番はトランザクション相当の更新で行う |

表の `!` は通常登録時必須、`?` は任意、`[]` は配列。任意項目は欠落を許容し、明示的な未入力はnull。空配列は要素なし。医療内容の推測で欠落を補わない。移行中の未確定候補は通常の必須チェックを迂回して公開せず、未整理レコードとして保持する。旧版の欠落はスキーマ移行で明示的に処理。

### 2.2 全共有レコードの共通項目

| 項目 | 型 | 規則 |
|---|---|---|
| id, type | ID!, enum! | 種類と不変ID |
| schemaVersion | integer! | 初期1。APIバージョンとは独立 |
| revision | integer! | 初期1、コミット済み更新ごとに+1。競合検知に使用 |
| createdAt, updatedAt | timestamp! | サーバー時刻 |
| createdBy, updatedBy | ID! | 認証済み内部userId。クライアント指定不可 |
| deletedAt, deletedBy | timestamp?, ID? | 両方nullなら有効、両方ありなら論理削除 |
| tagIds | ID[] | 対応する共有記録に任意付与、初期空 |
| importOrigin | object? | 移行出所・候補キー。秘密情報を含まない |

本文は個別辞書の項目と合わせて保存する。内部レコードに適用しない項目は省略できるが、種類ごとのスキーマで固定する。権限やactor、所有者、revision、監査時刻はサーバーが確定する。通常の編集で作成者・作成時刻を変更しない。

## 3. 物理保存・索引

### 3.1 フォルダとファイル

```text
NyanzManager/                      # 専用Drive・非公開
  system/
    manifest.json                  # current generation, schema, shard refs
    operations/                    # 冪等操作台帳と処理状態
    jobs/                          # 予約実行・保守・バックアップ状態
  data/
    cats/  visits/  examinations/  concerns/
    appointments/  calendar/  memberships/  examinationPlans/
    notes/  masters/  relations/  attachmentIndex/
    members/  userSettings/  notifications/
    histories/  conflicts/  trash/
  indexes/                         # home, locator, search, calendar, reverse refs
  media/originals/                 # バイナリ原本（名前は内部ID主体）
  media/previews/                  # サムネイル・互換表示用派生物
  staging/                         # 未確定アップロード・仮世代
  importJobs/                      # 移行台帳・欠落資料
  recovery/                        # 同一Drive内の回復用世代
```

名前は論理例。サーバー側設定に管理対象rootのDrive IDを置き、同名フォルダを名前検索だけで採用しない。内部IDからmanifest／locatorを経てDrive IDを解決し、所有者と管理範囲・参照状態を確認する。個人情報、原本、manifest、許可者一覧は公開GitHubや公開共有リンクに置かない。

### 3.2 分割方針

| 対象 | 初期分割案 | 読み込み方法 |
|---|---|---|
| 猫・薬・病院・種類・目的・タグ・フォルダ・テンプレート | 種類単位 | 必要なマスタをまとめる |
| 診察・検査・予約・自由予定・会員期間・検査計画 | 種類＋基準年＋連番 | 選択年／期間、ページング |
| 気になること・自由メモ | 種類＋連番 | 状態／フォルダ索引から取得 |
| 添付メタデータ・関連 | 種類＋ID範囲／連番 | locatorと逆参照で取得 |
| 履歴・競合・論理削除 | 種類＋年／連番 | 対象IDの索引、必要時のみ |
| メンバー・個人設定 | メンバー一覧、個人ID別 | 自分の設定だけ返す |
| 通知 | 利用者ID＋年月 | ページング、未読集計 |

基準年は記録の該当日付（不明はunknown）、複数年の会員は開始年、未定計画はunknown。日付変更による別シャードへの移動は同じコミットで行う。索引が旧シャードを指し続けないようにする。分割の暫定目標は通常1〜2MiBのUTF-8 JSON、超過前に連番分割、単独の巨大本文は専用シャードへ。実データに近い装飾・履歴込みの負荷試験で調整する。件数や文字数の利用者向け上限として確定しない。画像・PDF・動画をJSONにbase64で永続化しない。

シャードは `{schemaVersion, shardId, generation, records:[...]}`。manifestは `{schemaVersion,generation,committedAt,operationId,shards:[{shardId,driveId,sha256,byteSize}], indexes:{...}}`。変更されないシャードを新世代から参照してよい。全体コピーは不要。実際のDrive IDと機密情報は配布サンプルに含めない。

### 3.3 派生索引（原本ではない）

- locator：type/id → shardId、revision、状態。日付や名前によらず参照。
- home：猫基本情報と代表サムネイル、最新診察体重・前回通院、次回予約、未終了の気になること、計画・会員期限、最近の更新。削除・訂正時も再計算する。
- search：Ref、日付精度と期間、catScope、病院、タグ、タイトル、検索用本文、添付名・説明、関連シャード。OCRなし。原文と派生正規化文を区別。利用者の個人データや秘密情報は横断索引に入れない。
- calendar：Ref、日付・時刻、表示名、catScope、種類。診察や予約の原本から派生し、同一予定は1件。猫色は最新マスタから取得。記念日は表示年に展開（不明月日やうるう日ルールは後続決定）。
- reverseRefs：添付・タグ・マスタ・関連先ID → 参照元と状態（有効／ごみ箱／履歴／競合／復旧世代）。完全削除・復元判断に用いる。
- 索引は世代を明示し、原本と同一世代で公開。破損した索引は原本から再構築できる。検索はメモリ上の日本語部分一致を初期候補、NFKC等の正規化は検索用のみ。複数語・タグAND/ORの既定は未決。期間フィルターは部分日付の範囲重複を用い、日付不明を誤って特定日としない。

## 4. 論理データ辞書

各行に第2節の共通項目を追加する。以下は主要項目を網羅する設計案。コード名の変更は実装前にAPI設計と整合させる。

### 4.1 猫・病院・共通マスタ（F02/F03/F08/F09/F11/F14/F17）

| type | 項目（型） | 制約・関連 |
|---|---|---|
| cat | name:string!, sex:enum?, birth:PartialDate?, arrival:PartialDate?, breed:string?, coat:string?, neutered:bool?, microchip:string?, medicalHistory:RichDoc?, allergies:RichDoc?, death:PartialDate?, memo:RichDoc?, color:string!, rank:rank, photos:AttachmentUse[], representativeUseId:ID?, photoShape:enum, photoFraming:object? | 名前のみ利用者入力必須。初期色等は自動値。代表写真はphotos内。生存状態はdeath等から導出し、死亡猫も等しく表示。元画像の加工禁止 |
| chartNumber | catId:ID!, hospitalId:ID!, number:string! | 猫×病院の組を一意。先頭0を保持。削除／復元時に重複を検査 |
| hospital | name:string!, isPrimary:bool, address:string?, phone:string?, officialUrl:string?, reservationUrl:string?, hours:string?, closedDays:string?, primaryDoctorName:string?, reservationInstructions:RichDoc?, memo:RichDoc?, attachments:AttachmentUse[] | かかりつけ1件を案とする。名前だけで追加可。予約専用電話・LINE URLの追加は未決。予約サイトの資格情報を入れない |
| medicine | name:string!, kana:string?, memo:RichDoc?, attachments:AttachmentUse[], rank:rank | 名前のみ必須。処方・投薬・在庫テーブルは作らない |
| examinationType | name:string!, kana:string?, rank:rank | 血液検査など。名称変更で過去のスナップショットは変えない案 |
| appointmentPurpose | name:string!, rank:rank | 共有。予約には選択時の名前も保持 |
| tag | name:string!, color:string?, rank:rank | 機能共通。統合処理で参照を付け替える |
| folder | name:string!, parentId:ID?, rank:rank | 自由メモ専用。自己参照・循環不可。削除時は記録を削除しない |
| template | name:string!, body:RichDoc!, rank:rank | 共有定型文。挿入は複製、元テンプレート変更は既存本文に影響しない |

マスタ削除後の過去記録では名称スナップショットを表示し、参照切れを説明する。削除後の新規選択は禁止。猫名を変更しても同じcatIdで追跡。診察券番号や会員番号は個人情報として保護。

### 4.2 診察・検査・気になること（F04〜F07）

| type | 項目（型） | 制約・関連 |
|---|---|---|
| visit | date:PartialDate!, hospitalId:ID!, hospitalNameSnapshot:string!, doctor:DoctorChoice?, cats:VisitCat[], commonBody:RichDoc?, commonAttachments:AttachmentUse[] | 通常入力は日まで確定、猫1匹以上。catId重複不可。移行の不確定日・病院不明は要確認経由。予約／検査／気になることは関係テーブルで紐付け |
| examination | catId:ID!, date:PartialDate!, hospitalId:ID!, hospitalNameSnapshot:string!, examinationTypeId:ID!, typeNameSnapshot:string!, title:string?, reportPeriod:{from,to}?, body:RichDoc?, attachments:AttachmentUse[] | 1匹。資料だけ可。報告対象期間は案。診察・検査計画・特典実績と任意で関連。横並び比較／数値構造化なし |
| concern | scope:CatScope!, title:string!, observedAt:timestamp?, body:RichDoc?, attachments:AttachmentUse[], status:enum!, statusReason:string?, lineSent:bool!, lineAttachments:AttachmentUse[], entries:ConcernEntry[] | scope=selected/all。LINEは状態と独立。終了しても再開可。初期unconfirmed（未確認） |

VisitCat = `{catId, weightGrams?, body?, attachments[]}`。体重はkg小数第3位までの入力候補を整数gに変換（6.015kg→6015g、未入力null）。0や負値は通常入力不可。測定日は診察日。最新体重は有効な診察の猫別値から算出し、訂正・削除に追従。部分日付で順序が確定しない場合は要確認。独立した体重レコードを持たない。

DoctorChoice = `{kind:primary|other, nameSnapshot:string|null}`。かかりつけを選んだ時の名前を保存。その他は空欄可。かかりつけ未登録時のUIは未決。予約から診察に引き継いでも実際の担当医へ編集可。

ConcernEntry = `{id, occurredAt, createdBy, createdAt, updatedAt, updatedBy, body, attachments[], kind?}`。自由な経過記述を基本に、kind（相談／回答／対応／結果など）は任意候補。状態変更は監査履歴へ。状態値：unconfirmed=未確認、confirmed=確認済み、in_progress=対応中、observing=経過観察中、resolved=解決済み、unneeded=不要。終了扱いは最後2つ、LINE済みによる自動遷移なし。

### 4.3 会員・検査計画・予約・自由予定（F10〜F12）

| type | 項目（型） | 制約・関連 |
|---|---|---|
| membership | catId:ID!, hospitalId:ID!, hospitalNameSnapshot:string!, courseName:string?, joinedDate:PartialDate?, renewalDate:PartialDate?, expiryDate:PartialDate?, feeYen:integer?, membershipNo:string?, previousMembershipId:ID?, benefits:Benefit[], body:RichDoc?, attachments:AttachmentUse[] | 会員期間ごとに別ID。更新で旧期間と利用実績を保持。通常の検査計画と独立。料金は会費等で医療費集計なし |
| benefitUse | membershipId:ID!, benefitId:ID!, usedDate:date!, memo:RichDoc? | 1回の消化につき1ID。複数選択の一括登録は1操作。検査記録との関連は任意。回数超過はロック内で拒否 |
| examinationPlan | catId:ID!, hospitalId:ID?, examinationTypeId:ID!, typeNameSnapshot:string!, plannedDate:PartialDate!, title:string?, body:RichDoc?, attachments:AttachmentUse[] | 日・月・未定を許容。年・回数の自動繰返しなし。同種類複数可。予約／実績と独立 |
| appointment | scope:CatScope!, hospitalId:ID!, hospitalNameSnapshot:string!, scheduled:LocalDateTime!, doctor:DoctorChoice?, purposes:PurposeSnapshot[], purposeText:string?, body:RichDoc?, attachments:AttachmentUse[] | 取得済み予約のみ。対象猫必須。時刻必須。予約番号／方法／状態／準備欄／同行者なし。過去日で自動受診扱いしない |
| calendarEvent | scope:CatScope!, title:string!, eventDate:date!, time:string?, body:RichDoc?, attachments:AttachmentUse[] | 自由予定のみ。通院・検査・期限等は派生表示、複製しない。対象なしを許容 |

Benefit = `{id, examinationTypeId?, nameSnapshot, allowedCount}`。allowedCountは正整数。利用数は有効なbenefitUse件数から計算、残数を独立更新しない。更新時は新membershipIdと新benefitIdを付与。消化済み特典を重複消化しない。利用日に対する会員期間外登録は警告／拒否の方針を後続で決定し、日付が不明な場合も勝手に補完しない。

PurposeSnapshot = `{purposeId,nameSnapshot}`。目的の複数選択と自由入力は独立。キャンセル予約の内部削除／保持方針は未決（状態欄を新設しない）。iPhoneカレンダーへの追加は一方向、ICS候補。外部カレンダーID／追加日時の個人別保持は重複対策の案であり同期ではない。

### 4.4 自由メモ（F13〜F16）

| type | 項目（型） | 制約・関連 |
|---|---|---|
| note | title:string?, scope:CatScope!, hospitalId:ID?, folderId:ID?, body:RichDoc?, attachments:AttachmentUse[], rank:rank | タイトル必須可否は画面詳細で確認。本文・資料のみの記録も考慮。猫複数／全員／なし。複製は新ID、本文・配置を複製し同原本参照を安全に共有する案 |

タグは共通tagIds。フォルダ削除時はメモ自体を残す（未分類へ移動の案、子フォルダ処理は未決）。タグ統合は有効記録の参照を置換し、旧タグの履歴を維持。お気に入り・ピン・検索履歴は個人設定にのみ置く。ホームにお気に入り一覧は設けない。

### 4.5 レコード間関連（F04/F05/F07/F10）

relation = `{id,kind,from:Ref,to:Ref,createdAt,createdBy,revision,deletedAt?,deletedBy?}`。意味ごとに方向を固定、逆方向は索引で表示。2つのレコード両方に相手IDを二重書きしない。重複関係・自己関連を拒否。関連変更は本体コミットと同じ世代に反映する。

| kind | from → to | 規則 |
|---|---|---|
| appointment_visit | appointment → visit | 任意。通常は予約から診察作成。複数実績との関連要否は詳細決定 |
| visit_examination | visit → examination | 複数検査可。対象猫の整合を確認 |
| visit_concern | visit → concern | 任意複数。内容取り込みは本文のコピーであり原文を書き換えない |
| plan_appointment | examinationPlan → appointment | 1予約に複数計画。各計画の予約付替え可、通常有効1件案 |
| plan_examination | examinationPlan → examination | 任意。実績後付け可、通常有効1件案 |
| benefit_examination | benefitUse → examination | 任意。複数消化と同一検査の誤関連防止ルールは要確認 |

紐付けなしでも登録可。猫や検査種類等が矛盾する場合は説明し確認。関連先が論理削除中は非表示または削除済み表示とし、復元可能性を保持。完全削除時は関係を切り離し監査情報を残す案。無断で他記録を連鎖削除しない。

## 5. 共通本文・添付（F17/F18）

### 5.1 RichDoc

Tiptap/ProseMirror形式を候補とする型付きツリー。`{editorSchemaVersion:1,doc:{type:"doc",content:[...]}}`。本文の行順・空白・字下げ・記号を維持する。検索用plainTextは派生値であり表示原本にしない。HTML文字列の直接実行や任意スクリプトを許さない。

| ノード／属性 | 用途 |
|---|---|
| doc, paragraph, text, hardBreak | 文章、改行、空行、空白保持 |
| heading(level), bulletList, orderedList(start), listItem | 見出し・箇条書き・番号 |
| taskList, taskItem(checked) | チェックリスト |
| paragraph等のindent | 字下げ（具体的なエディター実装・上限は検証） |
| marks: bold, italic, underline, strike, textStyle(color), highlight(color), link(href) | 装飾とリンク。許可URLスキームのみ |
| attachment(useId) | 任意位置の写真・PDF等。移動してもuseIdが同じ |

添付ノードの内部IDは重複不可。本文のコピー・定型文挿入・メモ複製ではuseIdを再採番し、原本参照を引き継ぐ。添付ノードとattachmentsの一致を検証。本文の外に置く資料はplacement=standalone。両者の並び順は本文ツリー／standalone rankで管理し、同一useIdを重複表示しない。Undo/Redoは編集状態であり共有の変更履歴とは別。

### 5.2 添付メタデータ

| 項目 | 型・制約 |
|---|---|
| id | ID! 原本の論理ID（内容が違う差替えは新ID） |
| originalName, mimeType | string! 元ファイル名・検証済み形式。拡張子だけを信頼しない |
| byteSize, sha256 | integer!, string! 原本のサイズ、SHA-256（64桁16進） |
| originalDriveId | string! サーバー内部のみ。専用所有・管理root内 |
| previews | [{kind,driveId,mimeType,byteSize,sha256,width?,height?}] 派生物。元画質を変更しない |
| state | staging / ready / purge_pending / purged / missing（原本の状態） |
| createdAt, createdBy | timestamp!, ID! |
| mediaInfo | {width?,height?,pageCount?,durationMs?} 表示用の任意メタデータ |

AttachmentUse = `{id,attachmentId,displayName?,description?,placement:inline|standalone,displayMode:preview|card,previewSize:small|medium|large,rank?}`。プロフィール画像の形状・トリミングは表示属性として別保存。元画像のバイナリは不変。添付差替えは新attachmentId、旧版は履歴・競合・ごみ箱参照がある間保持。SHA-256による原本共有は権限・所有・内容・サイズを確認した場合のみ。単なるファイル名一致で統合しない。

アップロード台帳：`uploadId, attachmentId, ownerUserId, expectedSize, expectedHash?, mimeType, receivedOffset, state, createdAt, updatedAt, expiresAt?, operationId, serverSideSessionRef`。再開セッションURLは秘密としてサーバー管理、通常データ・ログ・バックアップに含めない。全体ハッシュを検証してからready、記録参照はreadyのみ。未完了の資料を保存済みとしない。仮ファイルの期限と掃除条件は未決。本番での自動削除は未確定データに限定し、確定記録・ごみ箱には適用しない。

## 6. 個人・通知・設定（F01/F03/F15/F16/F19/F20/F22）

### 6.1 メンバーと認証境界

member = `{userId, issuer?, subject?, verifiedEmail?, displayName, icon:{kind,value?}, role:admin|member, state:invited|active|revoked, invitedAt, joinedAt?, revokedAt?, revision}`。招待時に検証済みメールを照合し、Google方式採用時はissuer+subjectを一意に結び付ける。userIdは変更せず、表示名の変更が監査記録の紐付けを壊さない。アイコンはnone/emoji/image（画像は許可された添付参照）。専用Drive所有者はアプリ管理者と別。認証方式変更は承認待ち。独自パスワードやGoogleのパスワード・シークレットをここに保存しない。

セッション／Push購読はサーバーの制限領域に分離。セッション実装が確定した場合のみ、セッション識別子の安全なハッシュ、userId、発行・有効期限・失効、必要な検証情報を保存する。生のIDトークンや長命トークンを記録・バックアップ・GitHubに含めない。

### 6.2 userSettings（userIdごとに1件、本人のみ）

| 項目 | 内容・初期値案 |
|---|---|
| homeSections | {key,visible,rank}[]。猫写真・次回通院・気になること・予約ボタン・ショートカットは初期表示、健康診断等と最近更新は初期非表示 |
| shortcuts | {featureKey,visible,rank}[]。機能キーの許可リスト |
| bottomNav | 5枠。初期home,concerns,add,calendar,menu。両端固定、中央3枠変更・並替え・重複不可 |
| startMode,lastRoute | home（初期）／resume。最後の画面は許可ルートのみ。カレンダー表示形式は復元しない |
| catProfileSections | プロフィールの表示／順番。個人設定。猫ごと設定の要否は未決 |
| listModes | visits=full、examinations=materials初期。最後の形式を保持。薬などの並替えも個人保持案 |
| appearance | theme=natural_simple候補、fontSize,bodyFontSize,density,thumbnailSize（標準初期）、dateFormat=slash、weekday=true,relativeDate=true。フォント種類・ホーム猫写真サイズは設定しない |
| favorites | {target:Ref,rank,addedAt}[]。同一Ref重複なし、本人のみ |
| notePins | {noteId,rank}[]。自由メモのみ、本人のみ |
| searchHistory,savedSearches | {keywords,filters,usedAt?}[]、保存条件名・ID。個人のみ。保持件数は未決 |
| notificationSettings | 種類別のappEnabled,pushEnabled,timing。第6.3節 |

個人設定にもrevisionを持ち、本人以外の読み書きを拒否。初期化は当該カテゴリだけを規定値へ戻す。テーマや表示形式を変更しても共有本文を変更しない。メニュー自体は全機能の固定グループで、並替え・非表示の設定は設けない。

### 6.3 通知

| kind | 対象 | 初期ON/OFF案 |
|---|---|---|
| appointment | 予約リマインダー | ON |
| examination_plan | 検査予定 | ON |
| membership_expiry | 会員期限 | ON |
| unused_benefit | 未使用特典 | ON |
| concern | 気になること | OFF |
| other_update | 相手の追加・更新 | ON |
| anniversary | 誕生日・お迎え・命日 | OFF |
| backup_success | バックアップ成功 | OFF |
| backup_failure | バックアップ失敗 | ON |
| storage_warning | 保存容量不足 | ON |

notification = `{id,userId,kind,dedupeKey,target:Ref?,createdAt,scheduledAt?,readAt?,delivery:{appState,pushState,lastAttemptAt?,errorCode?},summary}`。userId＋dedupeKeyを一意にし、再実行で二重生成しない。既読は個人別。アプリ内とPushのON/OFFを分離し、タイミングは個別設定。上表は種類別の初期候補であり各チャネルの既定値は未決。Push購読のendpoint・鍵等は制限領域で保存し、本人／サーバー以外へ返さない。通知本文は個人情報を最小限にする。サーバーPushは未検証、ローカル通知成功だけで完了扱いにしない。

## 7. 更新・履歴・競合・ごみ箱（F21/F24/F26）

### 7.1 更新単位・整合性

1. 認証済み操作で `operationId, target, expectedRevision, changes` を受け取る。サーバーでスキーマ・認可・参照・容量を確認。大容量転送はロック外で仮登録。
2. ScriptLock内で現行manifestを読み、operationIdが既にコミット済みなら同一結果を返す。異なる内容で同じoperationIdを再使用した場合は拒否。対象のrevisionを照合する。
3. 変更シャード・履歴・索引・台帳を仮世代に書き、JSON／ハッシュ／関係を検証。単一manifestの現行世代ポインタ更新をコミット点とする案。読み込み側は開始時のmanifest世代を固定する。Driveに複数ファイルのACID保証があるとはみなさない。
4. manifestとoperationIdを再読し結果を確定。応答が失われた場合は結果照会し、二重適用を避ける。失敗世代は非公開の仮領域に残し復旧判定。ポインタ破損時は直前の検証済み世代から管理者復旧。世代の消去は参照とバックアップを確認してから。

operation台帳 = `{operationId,actorId,requestHash,targetRefs,state:prepared|committed|failed,baseGeneration,resultGeneration?,resultCode?,createdAt,updatedAt}`。ロック競合はBUSY、最新内容との差はCONFLICT。具体的な台帳とmanifestの原子性は障害注入試験で検証する。本番以外の別GASや手作業の直接書込みは競合制御を迂回するため禁止する。

### 7.2 履歴・競合

history = `{id,target:Ref,action:create|update|delete|restore,actorId,actorNameSnapshot?,at,beforeRevision?,afterRevision,before?,after?,attachmentDelta:{added,removed,replaced},operationId}`。初期は小さな本文の前後スナップショットを保存する案。添付は参照のみ、原本を重複コピーしない。任意版巻戻し機能なし。状態変更もupdateとして記録。完全削除・管理者操作等のセキュリティ監査は別台帳（本文を残さない設計を検討）。履歴の保持期間は未決。

conflict = `{id,target,baseRevision,currentRevision,submittedBy,createdAt,base?,submitted,current,attachmentRefs[],state:open|resolved,resolution?,resolvedBy?,resolvedAt?}`。競合時は双方の本文・添付を保持。解決はmine/theirs/manual、再度expectedRevisionを確認。採用しなかった内容も控えに残し、勝手に消さない。自動装飾マージは初期対象外。

### 7.3 無期限ごみ箱・完全削除

通常削除は共有レコードのdeletedAt/deletedByを設定。Driveの標準ごみ箱には移動しない。trash索引 = `{target,deletedAt,deletedBy,titleSnapshot,estimatedBytes,revision}`。原本と関連の復元可能性を維持、検索・カレンダーの有効データから除外。両利用者が一括選択／解除／復元できる。関連先が消失済み、マスタが重複等の場合は警告し解決を要求。

管理者のみ完全削除。対象の状態・revision・参照元を確認し、必要なものは先に保護する。論理削除済みかつ他の有効／削除済み／履歴／競合／復旧世代から参照されない原本のみ物理削除候補。処理を再実行可能にして状態を記録。履歴やバックアップに残るコピーの扱いは未決で、完全削除の説明に明記する。外部バックアップから復活する可能性と、サービス内部保持は別問題。無期限ごみ箱を容量不足時に勝手に消さない。

### 7.4 下書き

編集中の本文・添付仮ID・baseRevision・編集対象・updatedAtを共有確定データと分離。画面内メモリ保護は必須。中断後の復元に向けて認証付き個人draftまたは端末保護方式を評価する。保存場所とセキュリティは未確定。オフライン閲覧・編集・同期は追加しない。保存成功応答を受けるまで未保存表示。ログアウトや端末紛失時のデータ保護をAPI・認証詳細設計で決定。

## 8. バックアップ・容量（F23/F27）

### 8.1 ZIP形式と復元

- バックアップは基準世代を固定し、対象シャード・関係・履歴・競合・ごみ箱・ユーザー設定・原本・必要な派生物を含む。元のDrive IDに依存しない論理IDで参照し、復元先Drive IDへ写像を作る。
- `backup-manifest.json`：formatVersion, schemaVersion, backupId, generation, createdAt, createdBy, counts, entries[{path,byteSize,sha256,logicalId?,type}]。`data/`・`media/`等の相対パス。復元先のアカウント認証を別途設定。秘密鍵、パスワード、セッショントークン、OAuth情報、再開セッションURL、Push秘密を含めない。メンバーの個人情報を含むためZIPは機密扱い。暗号化・鍵管理は後続検証。
- backupJob = `{id,kind:manual|scheduled,mode:full|selective,baseGeneration,state,startedAt,finishedAt?,counts,bytes?,checkpoint?,errorCode?,destinationKind?,verifiedAt?}`。設定 `{enabled,frequency:daily|weekly|monthly, schedule?, lastSuccessAt?}`。初期毎週案。外部自動保存先は未確定。同一Driveの複製を独立バックアップとは呼ばない。
- 復元はZIP安全検査→ハッシュ・件数・スキーマ・参照照合→全／選択プレビュー（関連依存・衝突を明示）→仮世代へ登録→検証→コミット。既存記録を無断で上書きしない。管理者のみ。CSVは表形式の参照用、完全復元はJSON＋原本。CSVの数式インジェクション対策を行う。

### 8.2 容量集計

Googleアカウント全体の15GB共用枠を表示（DB・添付の別契約上限ではない）。Driveの実使用量とアプリ内の算出値を区別し、原本はDrive IDごとに一度だけ加算する。

| 内訳 | 内容 |
|---|---|
| JSON | 現行シャード、索引、履歴、競合、個人設定など |
| 原本 | 写真、PDF／スキャン、動画、その他（各サイズ） |
| 派生物 | サムネイル等 |
| 仮・復旧 | staging、未参照世代、同一Driveの復旧コピー等 |
| ごみ箱 | 論理削除にのみ関連する容量と他記録との共有容量を区別。上記の部分集合、二重加算しない |

capacitySnapshot = `{measuredAt, accountLimitBytes?, accountUsedBytes?, appUniqueBytes, breakdown, trashOnlyBytes, sharedTrashBytes, unknownBytes?}`。80%/90%警告は初期候補。仮領域とバックアップの追加容量を考慮して事前確認。残量不足時は入力を保持、必要な容量と失敗箇所を提示。自動課金・自動圧縮・自動削除なし。簡易添付一覧は低優先、元記録へ遷移のみ。

## 9. Appleメモ移行（F25）

importJob = `{id,sourceKey,sourceFormat,sourceName?,sourceHash?,state,createdBy,createdAt,updatedAt,checkpoint,counts,errors[]}`。sourceKeyは安全な元資料識別子、ファイル名だけに依存しない。移行の元ZIP全体を常時保存せず、必要な原文（秘密情報除外済み）とファイルを逐次処理する。

importCandidate = `{id,jobId,sourceBlockKey,sourceOrder,originalText,proposedType,proposedFields,uncertainties[],attachments:ImportAttachment[],state:unreviewed|approved|imported|skipped|unclassified|failed,targetRef?,operationId?}`。

ImportAttachment = `{sourceRef,normalizedRelativePath?,sourceHash?,placementKey,expectedName?,state:pending|matched|missing|uploaded|failed,attachmentId?}`。Markdown内の参照・添付位置を保持。パスの正規化、ZIPの危険パスや異常展開サイズを検査。ログに原文・秘密情報を出さない。認証情報が含まれる区画は原文保全対象からも除外し、除外数等だけ報告する。

- 日付・猫・病院・体重は候補抽出。部分日付・同日複数・順不同・複数猫・LINE相談・日常メモ等を推測で確定しない。未整理のまま保管でき、後から分類する。
- 同一sourceKey＋sourceBlockKeyで再開を追跡。原文ハッシュ・添付ハッシュ等で重複候補を検知するが、同じ内容だけで別診察を自動統合しない。
- 原文・改行・字下げ・記号・添付位置を保持する。原文と編集された記録を区別。添付未取得は欠落フラグ、後から追加し照合・解除できる。
- 981.5MBの通院ZIPは容量のみ確認済み。実物の全ファイル照合・iPhoneでの1GB級ZIPの処理は未実施。1,000件の模擬試験は実データ移行完了とは異なる。元のAppleメモを削除しない。

## 10. JSON例（すべて架空）

以下はデータ関係の例。IDs・日時・名称・体重は説明用で、実際の診察記録ではない。認証情報、Drive ID、実際の猫データを含めない。

```json
{
  "schemaVersion": 1,
  "shardId": "visits-2026-001",
  "generation": 1,
  "records": [
    {
      "id": "00000000-0000-4000-8000-000000000001",
      "type": "visit",
      "schemaVersion": 1,
      "revision": 1,
      "createdAt": "2026-12-21T03:00:00Z",
      "updatedAt": "2026-12-21T03:00:00Z",
      "createdBy": "00000000-0000-4000-8000-000000000002",
      "updatedBy": "00000000-0000-4000-8000-000000000002",
      "deletedAt": null,
      "deletedBy": null,
      "tagIds": [],
      "date": {"value": "2026-12-21", "precision": "day", "estimated": false},
      "hospitalId": "00000000-0000-4000-8000-000000000003",
      "hospitalNameSnapshot": "試験用病院",
      "doctor": {"kind": "other", "nameSnapshot": null},
      "cats": [
        {
          "catId": "00000000-0000-4000-8000-000000000004",
          "weightGrams": 4500,
          "body": {"editorSchemaVersion": 1, "doc": {"type": "doc", "content": [
            {"type": "paragraph", "content": [{"type": "text", "text": "架空の診察メモ"}]},
            {"type": "attachment", "attrs": {"useId": "00000000-0000-4000-8000-000000000005"}},
            {"type": "paragraph", "content": [{"type": "text", "text": "資料の後に文章を入力"}]}
          ]}},
          "attachments": [
            {"id": "00000000-0000-4000-8000-000000000005", "attachmentId": "00000000-0000-4000-8000-000000000006", "placement": "inline", "displayMode": "preview", "previewSize": "medium"}
          ]
        },
        {
          "catId": "00000000-0000-4000-8000-000000000007",
          "weightGrams": null,
          "body": null,
          "attachments": []
        }
      ],
      "commonBody": null,
      "commonAttachments": []
    }
  ]
}
```

この例は単体シャードの説明で、参照先猫・病院・ユーザー・原本は別シャードに存在する前提。未確定日付の例：`{"value":"2026-12","precision":"month","estimated":true,"originalText":"12月頃？"}`。特典と検査計画は別レコード、予約と診察も別レコードとして管理する。

## 11. スキーマ移行・検証

- schemaVersionとapiVersionとrevisionを明確に分ける。v0.5の名前衝突を再発させない。旧版の読み込みは対応版のみ、未知の将来版は読取・書込を拒否し、破壊的上書きを防止。
- スキーマ変更時はバックアップ、変換プレビュー、仮世代での変換、全参照・ハッシュ・件数確認、manifest切替。変更前世代から復旧可能にする。新旧アプリ混在時の互換性と強制更新表示を後続設計。
- 検証は単体（型、必須、日付、enum、重複、範囲、添付ノード）、関係（猫／病院／タグ／計画／特典／削除）、認可（個人設定、ID改変、管理者限定）、障害（競合、容量不足、応答消失、途中コミット、復元）、実機（長文・多件数・ZIP・PDF・動画）を分ける。
- 受入：2人が同じ資料を参照し、個人Drive容量を使わない。原本SHA-256一致。猫選択の切替・選択色、複数猫の1通院、最新体重の再計算、予約の1分単位、特典個別消化、無期限ごみ箱、個人設定の分離、移行の原文・欠落を確認。認証・独立バックアップ復元等の品質ゲートを実データ投入前に満たす。

## 12. 要件トレーサビリティ

| 要件 | データ設計対応 |
|---|---|
| F01 | home索引、userSettings.homeSections/shortcuts/bottomNav/startMode |
| F02 | cat、chartNumber、写真参照、部分日付 |
| F03 | cat/profile派生、CatScope、個人レイアウト |
| F04 | visit、VisitCat、DoctorChoice、relation |
| F05 | examination、examinationType、添付、relation |
| F06 | VisitCat.weightGrams、最新値の派生（独立体重なし） |
| F07 | concern、ConcernEntry、LINEフラグ、履歴 |
| F08 | medicine |
| F09 | hospital、chartNumber、DoctorChoice |
| F10 | membership、benefitUse、examinationPlan、relation |
| F11 | appointment、appointmentPurpose、LocalDateTime |
| F12 | calendarEvent、calendar索引、cat.color |
| F13 | note、添付、個人ピン |
| F14 | folder、tag、tagIds、逆参照 |
| F15 | search索引、個人検索条件 |
| F16 | 個人favorites、notePins |
| F17 | RichDoc、template、下書き |
| F18 | attachmentIndex、AttachmentUse、upload台帳 |
| F19 | userSettings.appearance/listModes |
| F20 | member、個人設定・認可境界（Googleログイン変更承認待ち） |
| F21 | revision、operationId、history、conflict、manifest |
| F22 | notification、個人設定、購読（Push未検証） |
| F23 | backupJob、manifest、復元、独立保存未決 |
| F24 | 論理削除、trash索引、参照確認 |
| F25 | importJob、importCandidate、ImportAttachment、origin |
| F26 | 下書き、operation再試行、世代管理、オフラインなし |
| F27 | capacitySnapshot、原本／JSON内訳、共通上限 |

## 13. 未決事項・後続工程

1. F20：個人Googleログインへの要件変更、招待・管理者移譲、本番署名検証と長期セッション、失効／端末保護。実データ投入前に解決。
2. F23：独立した自動バックアップの保存先・無料条件・暗号化・世代管理、実際の復元。手動ZIPと同一Drive内の複製だけでは確定要件を満たさない。
3. F22：本番Web Push、購読管理、通知タイミング・チャネル別初期値、準備通知の扱い。通知10種類は維持。
4. F04/F05/F10/F11/F12：部分日付と検査報告期間、同日体重の並び、関連の多重度、期間外特典、予約キャンセル、記念日・ICS重複。
5. F02/F09/F14/F15/F19：猫の並び・ランダム代表写真、かかりつけ・医師未登録時、予約専用電話／LINE、フォルダ子階層削除、複数語・タグAND/OR、OS明暗連動。
6. F17/F18/F21/F24/F25/F26/F27：エディターの正式スキーマ、HEIC/MOV、チャンク・並列数、シャード上限、原本共有と完全削除、履歴・競合・仮領域の保持、下書き保護、容量閾値、実ZIP移行。自動削除を確定扱いしない。

次工程：API・セキュリティ詳細設計（action別入力／出力／エラー／認可、正式な認証方式、状態遷移・コミット契約、障害・攻撃テスト）、その後実装計画と本体の縦切り試作。設計時点では外部サービス登録を追加しない。技術検証済みの小規模JSON・64MB分割転送・同一Drive復元等と、本番の整合性・安全性・速度を区別する。

## 14. 参照文書

- Nyanz_Manager_requirements_v0.2.md（GitHub main、docs/01_要件定義）
- Nyanz_Manager_screen_design_v0.1.md（GitHub main、docs/02_画面設計）
- Nyanz_Manager_technical_research_v0.3.md、Nyanz_Manager_architecture_design_v0.1.md（前工程の作成済み文書）
- 2026年12月20〜21日の実機試験 v0.1〜v0.6 の報告。試験結果と未検証事項は技術調査書を参照。

本書はデータ詳細設計の初版。機能の実装、本番の認証・移行・バックアップ検証、GitHubへの登録は未実施。
