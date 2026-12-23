# にゃんまね 接続試験リリース候補

同じコミットの全合成回帰・Chrome試験通過後に作成。実データ・既存デプロイ変更・認証秘密・本番公開を含まない。

## 所有者接続試験
1. 現行の専用試験環境を保全。既存P03gでdisableP03gを実行、HTTP_DISABLED確認。初期化は再実行しない。
2. gas/Code.gsで既存P03g生成コードを全置換し同一Webデプロイの新versionを作る。旧P02/P03fは変更しない。旧版への直接rollbackはschema世代により不可の場合あり。
3. 大容量架空試験のみ、専用rootと空き容量・保全を確認しP03G_CAPACITY_PROFILE=large_trialを設定（個別24MiB、確定2GiB/10000件、仮領域24MiB）。
4. pages-disabledは無効化候補。現行有効サイトに直接上書きしない。別途同じソースの接続先・client IDを設定した候補を作成し、全依存とmanifest/hashを検証して所有者確認後に配備。秘密を公開しない。
5. P03G_HTTP_ENABLE=1で再開。ログイン、保存、猫別レギュラー、架空ZIP複数、欠落表示、容量、再開をiPhoneで一括確認。大容量架空原本の転送と独立保全・別root復元を確認する。
6. 独立保全の専用非公開rootとowner用runP03gBackupStep、通知のowner用runP03gNotificationsを必要時設定。復元はHTTP停止中の別空rootのみ。

## 本番前の未完了ゲート
実1GB ZIP・実機転送、容量/速度、原本欠落、運用保全・復元、本番認可の安全審査（現状は固定TLS token endpoint直接受信の試験方式）、実データ投入の明示許可。CIはGAS/Pagesをデプロイしない。

- バックアップ画面の「状態を確認」「バックアップを依頼」は所有者の定期runP03gBackupStepを設定した場合に試験する。依頼はHTTP内で実行せず、管理者のみ。トリガー停止中は待機のまま。状態表示と実原本検証は区別する。
