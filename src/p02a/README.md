# P02a 認証・認可の先行試作 v0.1

## 範囲と結果

実装計画 P02 の途中成果。Google ID token をブラウザから受ける本番方式の候補を、Node.js 標準暗号 API と合成 RSA 鍵で参照実装・試験した。Google 本人確認や実データには接続しない。GAS、Drive、既存 P01 の変更・デプロイは行わない。F20 の Google ログイン方式への正式な要件変更確認は未完了。P01 実機確認も未報告。

- `auth-core.mjs`: challenge、proof/nonce、署名検証アダプター、招待/subject 固定、セッション期限・失効、本人領域、管理者照合。インメモリ参照実装。API 未公開。
- `reference-verifier.mjs`: Node.js 標準 crypto による RS256 署名検証。信頼する試験鍵は外から固定注入。実 Google JWKS 取得・鍵更新は未実装。
- `checks.mjs`: 合成 RSA 鍵を都度生成し、署名の偽造・改変、issuer/audience/nonce、期限、再送、招待、役割、個人設定、失効等の 30 項目を確認。Node.js 22 で 30/30 合格。

再現: `node checks.mjs`（このフォルダで実行、外部依存なし）。実際の鍵・メール・記録・ID token を入力しない。テスト用のメール文字列は架空の識別用であり送信処理はない。

## 残課題と次の方針

Apps Script V8 では Web Crypto API を利用できない。Node.js crypto もそのまま利用不可。jsrsasign は 2026-08-14 にサポート終了と公表されており、新規採用しない。node-forge 等の代替は保守状況・最新の署名検証関連の脆弱性・GAS 互換性の評価が必要。独自 RSA 実装、署名を無視する方式、tokeninfo の本番利用は禁止。

代替候補は標準 OIDC Authorization Code Flow（PKCE S256・state・nonce・固定 redirect URI、GAS から Google token endpoint へ HTTPS で直接交換）。OIDC Core §3.1.3.7 は直接受信した ID token に限り TLS サーバー検証を署名検証に代えられると規定する。ブラウザから渡された ID token にこの例外を適用しない。この方式への変更は設計・品質ゲート G01 の正式レビューと実機検証が必要。現時点で採用決定ではない。新規サービス登録を要求しない。Google Cloud の既存 OAuth 設定を変更する場合は必要な作業をまとめて案内する。

未検証: GAS 上の信頼できる署名検証または承認済み代替、実 Google 鍵取得・ローテーション、永続台帳と ScriptLock の原子性、実 2 アカウント、濫用制限、実際のセッション維持、再認証、更新・操作冪等性、全 API 認可、Drive へのアクセス、バックアップ・Push。参照実装の revokeForTest はテスト内部専用で本番 API ではない。G01/G02/G03 は未合格。実データ投入禁止を継続する。

参考（2026-12-21 確認）:
- Google Apps Script V8: https://developers.google.com/apps-script/guides/v8-runtime
- Google ID token: https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
- Google OIDC: https://developers.google.com/identity/openid-connect/openid-connect
- OIDC Core: https://openid.net/specs/openid-connect-core-1_0.html#IDTokenValidation
- jsrsasign: https://github.com/kjur/jsrsasign
- node-forge advisory: https://github.com/advisories/GHSA-2g46-22mc-6gwp
