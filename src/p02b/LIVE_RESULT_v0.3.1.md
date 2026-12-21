# P02b v0.3.1 実機結果・設計レビュー（2026-12-21）
状態: 管理者の予定試験完了、一般利用者待ち。P02全体および本番G01/G02は未合格。実データ投入禁止。
対象: iPhoneホーム画面アプリ UI v0.2.5、GAS P02b-v0.3.1。利用者から報告された表示結果を証拠とする。サーバー台帳や端末内部を直接監査したものではない。

## 実機証跡
- 起動試験: 自動再認証 OK / ホーム画面アプリ YES / 端末設定 保存済み
- GAS: P02b-v0.3.1 / 本人セッション数 3 / 旧セッション整理 1件
- 再認証 OK / admin / 同一認可コード再送 拒否
- 一括試験: 11/11 OK、NG 0、未確認 0

|試験|観測結果|
|---|---|
|本人・役割|OK|
|本人設定|OK|
|共有記録（合成）|OK|
|管理者専用操作|OK|
|他人の設定指定|VALIDATION_ERROR|
|役割偽装|VALIDATION_ERROR|
|偽セッション|SESSION_EXPIRED|
|未実装の完全削除|NOT_IMPLEMENTED|
|未認証|UNAUTHENTICATED|
|ログアウト|OK|
|ログアウトしたセッションの再使用|SESSION_EXPIRED|

旧セッション整理の件数は新GASの応答による。整理対象の古い別セッションのtokenによる再アクセス拒否を実機で個別に測ったわけではない（模擬試験では検証済み）。別利用者が同時に操作している場合の維持も模擬試験のみ。管理者の4回の起動の全逐次ログは受領していないため、最終結果以上の回数を証拠としない。
先行試験では未登録Googleアカウント FORBIDDEN、PKCE不一致 UNAUTHENTICATED（正常対照あり、Googleの正確な拒否理由は未取得）。初回ホーム画面の無操作認証は interaction_required、対話認証後は自動再認証成功。7日・30日経過、端末変更は未検証。
自動試験は前回実行時にcore/GAS各48/48、管理者・一般一括関数各11/11。今回再実行していない。

## 方式レビュー
OIDC Core 1.0 errata set 2 §3.1.3.7 は、クライアントがトークンエンドポイントと直接通信して取得したID tokenについて、TLSのサーバー認証を署名検証の代替とすることを認める。GoogleのOIDCガイドにも直接HTTPS応答に関する説明がある。本試作は固定Google HTTPS endpoint、証明書検証、redirect禁止、client secret、固定redirect URI、code+PKCE、state/nonce、iss/aud/azp/exp/iat/sub/email_verified確認、招待されたGmailと初回照合、sub固定を採用。ブラウザから任意ID tokenを受理せず、tokeninfoは使わない。署名自体の暗号学的検証は実施していない。TLS例外はこの直接受信経路に限り、外部JWTや保存済みtokenに適用しない。
既存SEC02/G01は署名検証を要求しているため、直接TLS方式の採用は変更提案（別文書）とし、無断で要件・ゲートを書き換えない。既存の認証ソースのレビューであり独立した脆弱性監査ではない。

## 残課題と扱い
|ID|内容|扱い|
|---|---|---|
|R01|実際の一般利用者: member、dark、admin.members FORBIDDEN、11/11、logout|P02判定前、帰宅後。招待初回期限7日|
|R02|F20変更・直接TLS方式の正式決定|利用者の明示承認待ち|
|R03|初回招待失効/再発行、全端末失効、seed交換・台帳復旧、旧デプロイ停止|本番認証実装/運用。旧デプロイは個別識別して停止。現在の試験を壊さない|
|R04|public challenge枠占有、無料quota、並行lock、応答消失、PKCE拒否の詳細|G01前。制限を単に緩めない|
|R05|同一originのコード・SW・CSP、配信改変、秘密スキャン|G01前。公開repoに実情報を置かない|
|R06|保存hintのプライバシー、本人固定、ログアウト後の自動起動停止、端末紛失|本番設計。永続bearerは不採用|
|R07|7日/30日未使用、機種変更、Googleセッション消失、PWA再認証時間|G04/P10で実測。成功を保証しない|
|R08|全本体API認可・添付アクセス・専用所有、独立バックアップ|P03以降の合成データ試験とG01/G02/G03|
|R09|本番Google OAuth公開状態・権限・回復手順|公開前。テスト招待期限とGoogle OAuth testingの制限を混同しない|

## 次工程との境界
P02の実2名試験・方式承認を残す。実データを使うP03または本番公開は不可。実装計画v0.1が許す範囲で、合成fixtureのみのUI準備は可能だがP03の完了・認証合格とは扱わない。次の利用者操作はR01だけを予定し、長期実測や本番認証運用は後工程でまとめる。既存の試験環境はR01完了まで維持。

参考（2026-12-21確認）:
- https://openid.net/specs/openid-connect-core-1_0-errata2.html#IDTokenValidation
- https://developers.google.com/identity/openid-connect/openid-connect
- https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
- https://developers.google.com/apps-script/guides/services/quotas
