# にゃんまね Cloud Storage移行: 所有者作業手順（未実行）

**現行の本番データベース・アプリURL・原本を維持する。** これは候補版であり、実クラウドでの試験結果を確認するまで本番のストレージモードを切り替えない。

## 1. Cloud Shell: 初期設定と速度比較

既存Firestoreプロジェクトを候補にする（現在の実プロジェクトと請求先を画面で照合）。請求先が未設定なら処理は停止し、自動リンクしない。試験バケットは本番と分離する。プロジェクト全体の予算500円・通知100/200/300/500円は暫定。アカウントの請求通貨がJPYでなければ処理停止する可能性がある。

この候補ブランチを取得後、まず dry run:

```sh
bash scripts/gcs-initial-setup.sh PROJECT_ID
```

確認後、実行:

```sh
bash scripts/gcs-initial-setup.sh PROJECT_ID --apply
```

Cloud Shellに表示された試験用JSONは速度比較ページだけに貼る。チャットに送らない。ブラウザは各地域について1 MiB部分取得、32 MiB取得、32 MiB送信を各1回。試験用データは24時間を目安にライフサイクル削除される（削除時刻の保証なし）。結果は数値のみ共有。実ファイルのiPhone表示・動画再生は別途確認する。

## 2. 採用リージョン選択後、本番用バケットを別に準備

```sh
bash scripts/prepare-gcs-production.sh PROJECT_ID us-west1
# または asia-northeast1
# dry runを確認してから末尾に --apply
```

スクリプトが出すバケット名とサービスアカウント名は非秘密。署名URL、リフレッシュトークン、サービスアカウント鍵は不要。

## 3. GASはまとめて1回更新する方針

- 候補版 `gas/gcs-live-candidate/Code.gs` と `appsscript.json` を使う。現在のGAS・既存デプロイ・プロジェクトは維持。iPhoneでCode.gsの全選択ができない前提で更新作業の詳細手順を案内する。manifestの既存スコープを照合してからcloud-platformを追加し、所有者が認可する。通常のGoogleログインには新しいDrive権限を追加しない。
- P03L_GCS_CANDIDATE_BUCKET、P03L_GCS_CANDIDATE_SIGNER を設定する。まだP03L_GCS_STORAGE_MODEや切替承認フラグを設定しない。
- `inspectNyanzGcsInventory` で正確な移行対象数・容量を確認する。元のDriveは削除しない。
- 移行を承認したら P03L_GCS_MIGRATION_APPROVED=YES を設定し、`startNyanzGcsMigrationCandidate` を1回実行する。専用の一時トリガーが自動継続する。状態確認 `showNyanzGcsMigrationCandidate`、停止 `pauseNyanzGcsMigrationCandidate`、再開は同じstart。通知/バックアップの既存トリガーは変更しない。
- 完了後 `checkNyanzGcsCutoverCandidate` は読み取りと変更予定の検証だけを行う。実際の切替は行わない。
- 実クラウドでの原本読み取り、画像/PDF/動画、2利用者、新規添付、バックアップ・隔離復元を確認し、合格した場合のみ切替承認を設定する。実際のテスト方法は環境確認後に確定し、未検証の状態で承認フラグを設定しない。
- 本番切替時はHTTPを停止し、バックアップ/復元/未確定アップロードがないことを確認。切替関数はFirestoreのCASとレシートを使い、正常完了後も自動ではHTTPを再開しない。新しい画面配備と明示的な再開は別段階。既存Drive原本を維持する。障害時に勝手に古いバージョンを再デプロイしない（新しいGCS参照を旧版が解決できないため）。

## 未実施の実環境確認
Cloud Shellコマンド、課金、IAM、CORS、実測、既存GASの追加認可、原本コピー、端末動作、本番への切替は未実施。CIの合格は実環境の合格ではない。Cloud Storageの転送量・費用はこの準備段階では0。
