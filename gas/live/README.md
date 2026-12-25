# にゃんまね 実運用候補（P03L）
- 既存 P03G 試験プロジェクト・保存先を変更しない。新規GASで使用する専用生成版。コード/試験はまだ実GAS配備前。
- 現行の保存・原本・履歴・共有処理を使うが、実運用のゲートは P03L_ENABLE=LIVE_PRIVATE。新しい空の非公開 root 名は NyanzManager-P03l-LIVE。既存の非公開移行原本フォルダは別に維持し、P03L_SOURCE_ROOT_ID に指定する。試験rootを使わない。
- Script Properties: P03L_ENABLE, P03L_ROOT_ID, P03L_SOURCE_ROOT_ID, P03L_CAPACITY_PROFILE=large_trial, P03L_CLIENT_ID, P03L_CLIENT_SECRET, P03L_SEED（ランダム32バイト base64url）, P03L_ADMIN_EMAIL, P03L_MEMBER_EMAIL（任意、初回は省略可）。HTTP_ENABLEは設定しない。秘密情報はGitHub・チャットに貼らない。
- redirect URI は https://chicken-nanban-96.github.io/nyanzManager-test/connected/live/ 。Google側で別clientまたは追加URIを設定。認証は従来のPKCE/nonce/招待確認に加え固定Google JWKSのRS256署名照合。実GASでBigInt・通信・認証の実行確認が必要。
- startNyanzLiveImport を所有者が1回実行すると、専用トリガーで順次登録する。手動の runNyanzLiveImportStep も可。初期化済み記録を上書きしない。移行原本の nyanz_prepared_seed.json と verified-media/ の分割ZIPを読み、1回に最大1原本、SHA256照合とcheckpointで再開。INITIALIZED_HTTP_DISABLED まで実行。ログは件数とコードのみ。完了・BUSY以外のエラーで専用トリガーを停止する。通常添付のstageとは別の進捗台帳を利用する。37点中24MiBを超えるPDF1点は別保全、今回の登録対象外。未取得添付は本文参照を維持。
- 完了後、専用デプロイを所有者実行で作成し、enableNyanzLive を所有者が実行。公開クライアントにはAPI URLとclient IDだけを入れる。実機でログイン、保存、再読込、再認証、許可外アクセス拒否を検証する。disableNyanzLive は緊急停止。
- 本番候補はまだ公開・起動しない。GASの時間制限で1原本を確定できない場合は更なる細分化が必要。既存の試験URL/公開閲覧版は変更しない。

### 定期処理（移行完了・HTTP有効化後）
`P03L_BACKUP_ROOT_ID` に専用の非公開 `NyanzManager-P03l-Backup-LIVE` フォルダIDを指定し、所有者が `installNyanzLiveMaintenance` を実行する。バックアップ確認は5分間隔、通知処理は15分間隔。周期はアプリの管理者画面から毎日・毎週（初期値）・30日ごと・停止を選択可能。手動依頼は周期停止中でも実行対象。過去12世代の完了履歴を表示するが、復元計画は最新世代対象であり、現在の保存先への統合復元は行わない。実トリガー稼働は所有者が確認する。

進行中のバックアップは開始時の記録世代と原本SHA-256に固定し、その後の通常保存で最初からやり直さない。原本が不足・不一致なら安全に停止する。

### 共有者を後から追加
初回は P03L_MEMBER_EMAIL を設定しなくても管理者だけで開始できます。共有者は未招待・無効状態となり、ログイン不可。後日、所有者が P03L_MEMBER_EMAIL に共有者のGmailを設定し `inviteNyanzLiveMember` を実行すると30日間の招待を発行します。既にGoogleアカウントを紐付けた共有者をこの関数で上書きすることはできません。

### 現行領域の完全削除
管理者のみ、完了済み独立バックアップがありバックアップ処理中でない場合に、確認した世代に対し実行できます。現行記録と対象履歴・競合控えを取り除き、再送台帳の本文を伏せます。関連する別記録や下書きがある場合は拒否します。旧保存世代、移行原本、過去のバックアップの物理ファイルは消しません。

### 運用中の保存形式最適化（schema7）
既存LIVEでは `disableNyanzLive` → 同じプロジェクトのコード.gsを全置換 → 同じデプロイの新バージョンへ更新 → `optimizeNyanzLiveStorage` をエディタから実行 → `STORAGE_OPTIMIZED` または `ALREADY_OPTIMIZED` を確認 → `enableNyanzLive`。初期化・移行元再読込・プロパティ編集は不要。旧記録・原本・履歴は削除しない。BUSYなら再実行、その他エラー時はHTTPを停止したまま結果確認。schema7確定後は旧GASへ直接戻さないこと。

### 大規模データの最適化再開
一括 optimize がタイムアウトした場合、最新コードに更新し同じデプロイを更新してから `startNyanzLiveStorageOptimization` を1回実行。HTTP停止状態を維持。1分間隔の専用トリガーが最大3断片ずつ処理し、非公開チェックポイントから再開する。最後に新HEADを確定、HTTPを再有効化してトリガー停止。古いHEADのまま途中で失敗しても原本・記録を保持する。最終確認前に手動でHTTP再開しない。`optimizeNyanzLiveStorage` は1回分の手動ステップ。タイムアウトした以前の実行が終了したことを実行一覧で確認してから開始。
