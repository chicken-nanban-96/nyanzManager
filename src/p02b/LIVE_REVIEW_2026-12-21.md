# P02b 実接続試験・一次レビュー 2026-12-21
状態: 試験専用・部分合格・本番移行不可。対象 GAS P02b v0.2、iPhone Safari 配信 UI v0.2.1（試験repo commit c2c5ba7e78aa662529ca4d50213316258d120b7a）。報告された画面と結果文字列に基づく。実データ、メール、秘密、トークン、認可コードは記録しない。

## 実接続結果
| 項目 | 結果 |
|---|---|
| Google discovery / PKCE S256 metadata | OK / true |
| 初期化と別GASデプロイ | OK |
| 管理者本人確認 | OK, admin |
| 同一認可コード再送 | 拒否 |
| session.me / settings.get / record.list / admin.members | 全てOK |
| 本人設定 | sage |
| 他人設定指定 / role偽装 / 偽セッション / 未実装完全削除 / 認証なし | 全て拒否 |
| logout / 旧session | OK / 拒否 |
| PKCE不一致 | UNAUTHENTICATED。正常ログイン対照あり。ただしtoken endpointのエラー種別未取得のため強制理由の独立確認は保留 |
| 許可外の専用Googleアカウント | FORBIDDEN（アプリ側拒否） |
| 実際の一般利用者 | 未実施。本人の帰宅後、通常ログイン、権限確認、ログアウト、結果コピー。member、dark、admin.members FORBIDDENを期待。招待期限は初期化後7日、初回紐付けにのみ適用。Google OAuthテストユーザー登録状況は未確認 |

## 一次レビュー（ソース確認、独立監査ではない）
- 固定HTTPS token endpoint、証明書検証、redirect禁止、ブラウザID token不受理。OIDC Core 3.1.3.7の直接TLS受信例外は存在するが、署名検証を行わない。既存SEC02/G01の署名要件と差異あり。正式方式決定・設計改訂・承認までG01未合格。Googleの公式署名検証推奨も考慮。独自RSAやtokeninfoへの安易な切替は不可。
- iss/aud/azp/exp/iat/nonce/sub/email_verifiedを確認。初回Gmail完全一致後sub固定。state/challengeを短命一回限りとし、PKCE verifierハッシュを照合。発行secretは端末Web Crypto生成、サーバー内のみ。セッションはHMAC導出、ハッシュ保存、ロールを毎回台帳参照、ScriptLock。実GAS同時実行・故障注入は未試験。
- P02bの既存モック38/38は過去の結果。今回再実行なし。state/nonce改変、期限、同時再送、全失効、台帳障害、鍵更新、PKCE拒否の詳細証拠は別途必要。
- 公開challengeの全体上限8、12回/分は枠占有・GAS無料quota枯渇を防ぎきれない。セッション上限8、閉じた端末の旧セッションが期限まで残る可能性。回復・失効設計必須。招待再発行手順未実装。再初期化は禁止。
- メモリ内セッションのみ。再読込、タブ終了、PWA再起動、pagehideで保持しない。長期ログインの要求は未達。長命bearerをlocalStorageへ置かない。無料の既存環境で安全な方式を比較する。
- GitHub Pagesの別パス・別repoは同一origin。CSPはmetaのみ、同一originの他コード/SW・配信改変のリスクは残る。独立origin、静的配信保護、実機の履歴/復帰、CSPヘッダー限界を評価する。
- UIで通信中に全操作が無効になるが状態表示が不足。ログイン成功後の再送試験完了までボタン無効だった。初回ボタン無効はv0.2.1の別ファイル読み込みで解消したが原因断定不可。修正方針: 処理中表示、段階的進捗、タイムアウト・再試行、結果のコピー後も状態維持、要求ID一致確認。今回の実機試験中は配信挙動を変えない。
- 停止操作はdisableP02b（試験用フラグ削除・challenge/session全消去）。一般利用者試験後に実施。旧v0.5 GASは変更しない。本番に試験用APIを含めない。

## 次の判定
F20変更と認証方式の正式合意、G01残試験、G02実2名、長期利用性、G03独立バックアップ未完。P02完了とはしない。P03実データ投入不可。設計変更は別記録で承認を得る。
参考: https://openid.net/specs/openid-connect-core-1_0-errata2.html#IDTokenValidation ; https://developers.google.com/identity/gsi/web/guides/verify-google-id-token （2026-12-21確認）
