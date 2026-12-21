# Nyanz Manager API詳細設計書 v0.1

2026年12月21日｜工程06｜設計案・実装前

## 1. 適用範囲・前提

要件定義v0.2 F01〜F27、画面設計v0.1、技術調査v0.3、アーキテクチャv0.1、データ設計v0.1を基準とする。物理保存は専用Drive、APIは所有者実行GAS、画面はPWA。記録のフィールドはデータ設計§2〜9を正とする。本書はAPI契約の初版であって本番APIの完成を意味しない。認証方式変更・安全なセッション・独立自動バックアップ・Pushの未決事項は維持する。Googleログインは承認待ちの第一候補。

## 2. 通信契約

- 公開GAS URLは秘密ではない。機密・更新系はHTTPS POSTのみ。GETは機密を含まない稼働確認のみ。試験で成功した `text/plain;charset=UTF-8` のJSON本文とContentServiceのリダイレクト追従を候補とする。CORSを認可とみなさない。ブラウザ・GASの実機適合を検証する。URL・クエリ・Referrerに認証情報を置かない。credentials omitを候補とし、Cookieへの依存を前提としない。
- APIの入口を共通dispatcherに限定。action許可リスト、入力上限、スキーマ、セッション／ロール、対象の認可を通った後のみ処理。試験専用actionは本番に含めない。未知のactionや余分な権限フィールドは拒否する。
- `apiVersion` は通信仕様、`schemaVersion` は保存形式、`revision` は個別レコードの更新番号、`generation` はコミット世代。混同しない。`requestId` は要求ごとの相関ID、`operationId` は同じ変更の再試行で固定するUUID。要求ログはID・action・処理時間・コード等に限定。
- 認証開始／ログインを除く全actionはセッション必須。ロール・actor・Drive所有者はサーバー側で確定。共有記録と個人領域を別扱いとする。クライアント指定userIdによる他人設定取得、Drive ID／任意URLの直接指定は禁止。

```json
{"apiVersion":1,"action":"record.update","requestId":"00000000-0000-4000-8000-000000000001","operationId":"00000000-0000-4000-8000-000000000002","auth":"<短期限セッション>","payload":{"target":{"type":"note","id":"00000000-0000-4000-8000-000000000003"},"expectedRevision":3,"changes":{"title":"架空のメモ"}}}
```

```json
{"apiVersion":1,"requestId":"00000000-0000-4000-8000-000000000001","ok":true,"code":"OK","data":{"target":{"type":"note","id":"00000000-0000-4000-8000-000000000003"},"revision":4,"generation":21}}
```

```json
{"apiVersion":1,"requestId":"00000000-0000-4000-8000-000000000001","ok":false,"code":"CONFLICT","data":{"conflictId":"00000000-0000-4000-8000-000000000004","currentRevision":4,"submittedPreserved":true},"retryable":false}
```

上記認証文字列・ID・本文はすべて架空。実装ではトークンの空白・形式も検証する。HTTPステータスが200でもok=falseを処理。JSON以外（GoogleエラーHTMLなど）やHTTP異常は通信失敗と区別。レスポンスを失った更新は無条件で新規operationIdを作らない。

### 2.1 型・入力制約

Ref、PartialDate、CatScope、RichDoc、AttachmentUse、LocalDateTimeはデータ設計§2/5。JSON文字列UTF-8、数値安全整数、日付実在検査、enum固定、UUID検証、未知キー拒否。本文のノード深さ／総サイズ、ページ件数、検索語長、配列、添付サイズをサーバーで制限し、ユーザー向け制約は実測後に承認。暫定ページ件数50（最大100）、通常JSON本文1MiBを目安、長文上限は実機検証後調整。添付チャンクは8MiB候補（base64約10.7MiB＋JSON、上限を個別設定）。上限未確定を無制限と宣言しない。サーバー生成フィールドをchangesに含められない。部分更新は許可されたフィールドのみ。配列は項目IDで編集するか全置換を明示し、暗黙のマージ禁止。nullと欠落の差を維持。件数やバイト数が申告と一致しない入力は拒否。

## 3. action一覧と契約

権限：P=認証前（限定）、M=有効メンバー両者、S=本人のみ、A=管理者のみ、R=管理者＋新しい本人確認＋確認トークン。Wは永続変更（operationId必須）、Eは対象revision必須。読取でも対象の状態・参照を検証。各行の出力はdata内の主要項目。共通エラーは§6。action名は初版案。

| action | 権限/種別 | payload | data・追加条件 |
|---|---|---|---|
| session.challenge | P | nonce登録用情報（セキュリティ設計§3） | challengeId,nonce,expiresAt。個人情報なし、濫用制限 |
| session.login | P | challengeId,idToken,proof | user,session,expiresAt。署名検証、招待確認、一度限り |
| session.me | M | なし | user,role,expiresAt（本人のみ） |
| session.renew | M/W | 再認証情報、更新用proof | 新session、旧session失効。永続方式は未決 |
| session.logout | M/W | なし | revoked=true。失効済み時も安全に終了 |
| session.reauth | M | challengeId,idToken,proof,purpose | 短期限の目的限定確認情報。別人不可 |
| home.bootstrap | M | knownGeneration? | generation, cats, homeSummary, mySettings, unreadCount、必要マスタ。差分なし通知可 |
| sync.head | M | knownGeneration | generation,changedKinds。本文なし |
| record.list | M | type,filters,sort,cursor?,limit? | items,nextCursor,generation。通常は論理削除除外 |
| record.get | M | target | record,relatedSummaries,attachmentUses。削除済みはtrash経由 |
| record.create | M/W | type,fields,readyAttachmentIds?,relations? | target,revision,generation。猫/病院等の関連検査 |
| record.update | M/W/E | target,expectedRevision,changes,relationChanges? | target,revision,generation。競合は控え作成 |
| record.trash | M/W/E | target,expectedRevision | deletedAt,revision,generation。物理削除なし |
| record.duplicate | M/W | target | newTarget,revision。自由メモのみ、添付useId再採番 |
| master.list | M | type,cursor? | items。病院・薬・検査種類・目的・タグ・フォルダ・テンプレート |
| master.save | M/W/E（更新時） | type,fieldsまたはtarget,expectedRevision,changes | record。病院名のみ即時追加可 |
| master.reorder | M/W | type,orderedIds,expectedRevisions | revisions。重複・欠落確認、原則全順序を一コミット |
| master.mergeTags | M/W | source,target,expectedRevisions | affectedCount,generation。旧タグ履歴保持、事前確認 |
| relation.list | M | target | relations,relatedSummaries |
| relation.change | M/W | add[],remove[],expectedRevisions | changed,generation。データ設計§4.5の方向・猫整合 |
| visit.fromAppointment | M/W | appointmentId,expectedRevision,fields | visit,relation。実際の担当医編集可。予約は自動受診化しない |
| concern.addEntry | M/W/E | target,expectedRevision,entry | record。経過・LINE・状態は独立 |
| membership.renew | M/W/E | target,expectedRevision,newPeriod,benefits | newMembership。旧期間を維持、利用リセット |
| membership.useBenefits | M/W/E | membershipId,expectedRevision,benefitIds[],usedDate,relations? | benefitUses,remaining。全件の回数整合をロック内で検査 |
| calendar.list | M | from,to,kinds,catFilter | events,generation。予約等の派生は一件、色帯用猫ID、部分日付別枠 |
| search.query | M | keywords,filters,scope,cursor?,limit? | results,nextCursor,generation。平文索引、OCRなし、本人情報混入禁止 |
| search.index | M | knownGeneration,cursor? | 許可された共有索引のページ。メモリ内検索候補 |
| settings.get | S | なし | settings,revision |
| settings.update | S/W/E | expectedRevision,category,changes | settings,revision。下部ナビ等の制約 |
| settings.reset | S/W/E | category,expectedRevision | settings。選択カテゴリのみ |
| favorite.set | S/W/E | target,enabled,expectedRevision | settingsRevision。個人別 |
| notePin.set | S/W/E | noteId,enabled,expectedRevision | settingsRevision。自由メモ限定 |
| notification.list | S | unreadOnly,cursor? | items,unreadCount |
| notification.read | S/W | ids[]またはallBefore | unreadCount。本人対象のみ |
| notification.subscribe | S/W | endpoint,keys,deviceId | subscriptionId。Push未検証、URL厳格検査 |
| notification.unsubscribe | S/W | subscriptionId | removed。本人のみ |
| attachment.init | M/W | size,sha256,originalName,mimeType | uploadId,attachmentId,chunkSize,receivedOffset。仮登録 |
| attachment.upload | M/W | uploadId,offset,dataBase64,chunkHash | receivedOffset,state。offsetを照合、受信済みの再送を重複保存しない |
| attachment.status | M | uploadId | state,receivedOffset,expectedSize。仮登録者のみ |
| attachment.finish | M/W | uploadId | attachmentId,state,sha256,byteSize。原本検証、ready未満は参照不可 |
| attachment.cancel | M/W | uploadId | state。参照済み原本を削除しない |
| attachment.read | M | context:Ref,useId,variant,offset,length | dataBase64,offset,byteSize,sha256,mimeType。参照認可、公開URLなし |
| history.list | M | target,cursor? | entries,nextCursor。共有記録の履歴のみ |
| history.get | M | target,historyId | before,after,attachmentDelta。旧原本の参照条件確認 |
| conflict.get | M | target,conflictId | submitted,current,base?,currentRevision,attachments。解決に必要な共有内容 |
| conflict.resolve | M/W/E | conflictId,expectedRevision,choice,manualFields? | revision,generation。再競合、非採用控え保持 |
| draft.save | S/W | draftId?,target?,baseRevision,content,readyAttachmentIds | draftId,revision。中断保護候補、本人領域 |
| draft.get | S | draftId | draft。オフライン機能ではない |
| draft.discard | S/W | draftId | removed。共有原本は維持 |
| trash.list | M | types,cursor? | entries,nextCursor |
| trash.restore | M/W | targets[{target,expectedRevision}] | perItemResult,generation。関連消失・重複確認 |
| trash.purgePreview | A | targets[] | impacts,blocked,confirmationId,expiresAt。変更なし |
| trash.purge | R/W | confirmationId | jobId。対象・revision・影響を再検査。管理者のみ |
| import.create | M/W | sourceKey,sourceFormat,metadata | jobId。原文・添付は秘密除外後 |
| import.candidates | M | jobId,cursor? | candidates,checkpoint。作業担当者または明示認可範囲 |
| import.review | M/W/E | jobId,candidateId,expectedRevision,decisions | candidate。未整理・欠落を保持 |
| import.commit | M/W | jobId,approvedCandidateIds | jobId,counts,checkpoint。重複・部分成功報告 |
| import.status | M | jobId | state,counts,checkpoint,errors。再開可能 |
| import.cancel | M/W | jobId | state。確定済み記録は消さない |
| backup.create | A/W | mode,selection?,destinationKind | jobId,baseGeneration。独立先未検証 |
| backup.status | A | jobId | state,counts,bytes,checkpoint,verifiedAt? |
| backup.list | A | cursor? | jobs,verifiedAt,nextCursor |
| backup.read | A | jobId,entryId,offset,length | manifestまたは検証済みバイト範囲。ZIP逐次出力候補 |
| backup.settings | A/W/E | expectedRevision,enabled,frequency,schedule? | settings。外部自動先未確定 |
| restore.stage | A/W | backupManifest,mode,selection? | jobId,uploadPlan。別領域・安全検査 |
| restore.preview | A | jobId | impacts,conflicts,validation,confirmationId。検証済みのみ |
| restore.commit | R/W | jobId,confirmationId,expectedGeneration | generation,counts。既存世代退避、変更があれば再確認 |
| export.create | A/W | format,selection? | jobId。JSON/CSV/ZIP、CSV数式対策 |
| admin.members | A | なし | members。必要最小限、subject等の生値を返さない |
| admin.invite | A/W | verifiedEmail,role | invitationId。管理者移譲は未決、最後の管理者保護 |
| admin.revoke | R/W/E | targetUserId,expectedRevision | revokedAt。全セッション失効、共有記録維持 |
| admin.capacity | M | なし | accountLimitBytes,accountUsedBytes,breakdown,measuredAt。詳細運用情報は管理者に限定 |
| operation.status | M | operationId | state,resultCode,resultGeneration?,result。本人の操作のみ |
| job.status | M | jobId | state,checkpoint,counts。種別による追加認可 |

import操作は元の要件で管理者限定とはされていないため両利用者案。全体バックアップ・復元は管理者限定。管理者権限付与／移譲、招待通知方法、初期管理者の安全な登録手順はセキュリティ設計に従い承認する。システム定期処理は内部関数のみ。クライアントからcronを指定しない。

## 4. 一貫性・冪等性

- 全W操作で actor+operationId と正規化payload/actionのハッシュを照合。認証情報・requestIdはハッシュ対象外。同じ操作で別内容はIDEMPOTENCY_MISMATCH。複数チャンクの各操作IDは別で再送は同一ID。台帳の保持期間は未決、期限切れ後も対象の存在を再確認し二重作成しない。
- ScriptLock内で新しいmanifest、メンバー状態、対象revision・参照・回数を再確認。大容量I/Oはロック外。仮シャードと履歴、索引、操作台帳を検証し、単一ポインタの更新をコミット点とする案。全読取は基準世代を固定し、更新中に新旧混合しない。manifestの単一更新の障害回復も実証が必要。
- 競合でsubmitted（添付含む）が保存できた場合だけCONFLICT＋conflictId＋submittedPreserved=true。容量不足等で控え保存不能なら別エラーとsubmittedPreserved=false。端末下書き保持。解決で新しいrevisionを照合。履歴に採用しない側も控えとして残す。
- 期限付きページカーソルは世代・検索条件・認証主体に束縛、改変拒否。期限切れ／世代変更でPAGE_STALE、最初から読込。索引未更新時は混在結果を返さない。
- 一括操作は各対象ごとに結果と失敗理由を返す。会員特典の同日複数消化やレコード＋関係の変更は一コミット、部分確定不可。ごみ箱の一括は部分成功を明示し失敗のみ再試行できる設計案。

## 5. 添付・ジョブ状態

upload: staging→uploading→verifying→ready。障害はinterrupted、回復不可はfailed/cancelled（確定原本とは別）。再開前に認証・登録者・offset・サイズ・元ハッシュ再検証。Drive resumable URLはサーバー内。末尾以外256KiB倍数。8MiB/取得最大3並行は候補。各Range応答はサイズ・位置・所有者・MIME確認。原本全体SHA-256は信頼できる方法で検証する（GASメモリ・実行時間上、Driveのsha256Checksum利用可否等を要実証）。確認できない状態でreadyにしない。派生プレビュー生成失敗で原本消失なし。一般利用者の添付直リンク禁止。履歴やごみ箱からの読取は当該参照を確認。

job: queued→running→paused/retry_wait→running→completed/failed/cancelled。進捗はチェックポイントごとに確定、期限や日次制限時は停止理由表示。completedは件数・ハッシュ・参照検証完了時のみ。backupの成功は独立先で検証済みか区別。復元ジョブは検査→ステージ→プレビュー→確認→コミット→検証。コミット前は現行世代を変更しない。操作中に利用者が閉じても確定分は保持する。トリガー重複はlease＋operationIdで制御。leaseの回収と期限は障害試験で決める。

## 6. エラーと画面対応

| code | 意味 | クライアント対応 |
|---|---|---|
| UNAUTHENTICATED / SESSION_EXPIRED | 認証なし・期限切れ | データを隠し再認証。未保存本文は安全に保持、認証前の再送なし |
| FORBIDDEN | 許可なし・役割違反 | 対象内容を返さない。権限を確認 |
| REAUTH_REQUIRED | 重要操作の本人再確認 | 新認証、プレビュー再確認 |
| VALIDATION_ERROR / PAYLOAD_TOO_LARGE | 項目・サイズ不正 | フィールドパスと安全な理由、入力を保持 |
| NOT_FOUND | 存在しない／認可できない対象 | 他人の存在を推測させない |
| CONFLICT | revision差 | 両内容を比較、選択・手動統合 |
| IDEMPOTENCY_MISMATCH | 操作IDの異内容再利用 | 新規操作と区別。自動再試行停止 |
| BUSY / RATE_LIMIT / RETRY_LATER | ロック・回数制限 | 指示された待機＋上限付き指数バックオフ、重複送信防止 |
| PAGE_STALE | ページ世代変更 | 最新の一覧を再取得 |
| QUOTA_EXCEEDED | 容量不足 | 残量、必要量、入力保護。自動課金・削除なし |
| UPLOAD_INCOMPLETE / OFFSET_MISMATCH | 添付未確定／位置違い | status照会、位置復帰、元ファイル再選択 |
| HASH_MISMATCH / MEDIA_UNSUPPORTED | 原本不一致／表示不可 | 確定禁止または原本保持し表示不可を明示 |
| REFERENCE_CONFLICT / BENEFIT_EXHAUSTED | 参照・特典回数矛盾 | 修正候補、無断連鎖削除なし |
| CONFIRMATION_STALE | 影響範囲が変化 | 再プレビュー。無条件再実行禁止 |
| SCHEMA_MISMATCH / API_VERSION_MISMATCH | 互換外 | 更新を案内。旧アプリの書込停止 |
| INTEGRITY_ERROR / MAINTENANCE | 世代／ファイル異常、保守 | 読取も安全確認できるまで停止。管理者復旧 |
| INTERNAL_ERROR / NETWORK_ERROR | 内部・通信エラー | 安全な問い合わせID、更新はoperation.statusを照会 |

機密が出るエラーメッセージ、内部ファイルID、署名鍵、スタックは返さない。ブラウザでのAbortはサーバー停止を意味しない。通信切断時は確定・未確定を照会してから操作する。

## 7. 画面・実装への対応

H/C→home/bootstrap、record、settings。V/X/Q/D/B/R/M/K/N→record・master・relation・専用action。S→search/favorite/notification。E→attachment/history/conflict/draft。P→session/settings/admin。T→trash/backup/restore/export/capacity。I→import。F01〜F27をテスト計画で追跡。通常操作でGoogle専用アカウントへの切替を求めない。ダミー試験で契約を先に検証し、本番署名検証とG01〜G03の合格まで実データは禁止。

参照：既存5設計書、Google Content Service https://developers.google.com/apps-script/guides/content 、Drive upload https://developers.google.com/workspace/drive/api/guides/manage-uploads 、GAS quotas https://developers.google.com/apps-script/guides/services/quotas （2026-12-21再確認）。この文書の追加設計は未実装・未検証。
