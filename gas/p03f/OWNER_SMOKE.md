# P03f 統合保存・保全 所有者実行試験（架空データ専用）

## 実施条件
本番ではない。既存のP02b/P03eプロジェクトやフォルダを使わない。専用アカウントのマイドライブに、互いに別の新規・空・非公開フォルダを3個作成する。

| 用途 | フォルダ名 | Script PropertiesのIDキー |
|---|---|---|
| 保存 | NyanzManager-P03f-SYNTHETIC | P03F_ROOT_ID |
| バックアップ | NyanzManager-P03f-Backup-SYNTHETIC | P03F_BACKUP_ROOT_ID |
| 隔離復元 | NyanzManager-P03f-Restore-SYNTHETIC | P03F_RESTORE_ROOT_ID |

新規GASプロジェクトにこのディレクトリの生成済み `Code.gs` と `appsscript.json` のみを配置する。`OwnerSmoke.gs` と `BackupSmoke.gs` は生成元であり重複配置しない。Drive全体の権限を要求するため他用途のアカウントには設定しない。Webアプリとしてデプロイしない。

Script Propertiesに上記3フォルダIDと `P03F_ENABLE`、`P03F_BACKUP_ENABLE`、`P03F_RESTORE_ENABLE` をそれぞれ `SYNTHETIC_ONLY` として設定。秘密・ID・認証情報はGitHubやチャットに貼らない。既存の設定を移さない。エディタから **`runP03fAllSmoke` を一度だけ手動実行**。出力された合否JSONのみを確認する。

## 試験範囲
保存14項目：SHA-256/UTF-8、初期化・再初期化拒否、未認証拒否、本人認証、共有記録作成・別実行取得・再送、資料分割転送・別実行再開・他人拒否、下書き永続化と資料の本人限定、正式保存と下書き削除、共有原本と操作結果、ログアウト失効、一時認証の削除。
保全5項目：別フォルダへのバックアップ、検証・重複防止、空の別領域への復元、元データ不変と原本一致、上書き拒否・認証除外。

実Google OAuth交換・実画像デコード・iPhone・Web通信・本番認可は対象外。独立フォルダ間の復元試験であり、同一Googleアカウントの喪失やアカウント外バックアップを保証しない。定期バックアップ・旧世代の物理削除は未接続。

成功・失敗ともに試験状態を保持し再実行を拒否する。実行終了後は3つのENABLEプロパティを削除して停止。失敗時は設定やファイルを勝手に消去・再初期化せず、合否のみを確認する。既存データの変更、共有設定変更、旧世代blobの物理削除は行わない。再試験時は結果確認後、新しい独立プロジェクトと空フォルダを用意する。

## 開発者向け
リポジトリルートで `node scripts/build-p03f.mjs` により再生成、`node scripts/build-p03f.mjs --check` で一致確認、`node tests/p03f-package-checks.mjs`、`node tests/p03e-backup-checks.mjs` で模擬試験。生成コードはモジュールごとのスコープを保持。実Drive試験は未実施。公開試験版・既存GASを変更しない。実データ投入禁止。
