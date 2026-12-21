# P02b OIDC 認可コード方式 試作 v0.1（未接続）

P02aの続き。GASで独自RSA実装やtokeninfoに頼らない代替候補。OIDC Core §3.1.3.7 の直接TLS受信の例外を使用する設計案。固定 Google HTTPS token endpoint に GAS から code + PKCE S256 + confidential client secret + 固定redirect URIで交換する。ブラウザからID tokenは受理しない。TLS証明書検証有効・redirect拒否。取得したID tokenの署名はこの方式では検証しないため、署名検証済みとは表現しない。正式レビュー・方式変更承認・実Google試験が必要。F20の変更も正式確認待ち。

## 試作
- gas/p02b/Code.gs: challenge、state/nonce/PKCE、使い捨て、固定交換、claims検査、2名限定招待、subject固定、短期限セッション、役割/本人設定、ログアウト。ScriptProperties単一台帳 + ScriptLock。原本・Drive操作・Google access/refresh token保持なし。P02B_ENABLEが明示設定されない限り動作しない。公開実記録API・管理者変更・復元等は存在しない。
- preview/: GitHub Pages用静的UI（config空、未配信・未接続）。短命PKCE verifier/stateのみsessionStorageに一時保管しcallbackで消去、認可codeはURLから除去、セッションはメモリのみ。リロード/閉じた際の長期ログイン未達。実機でSafari/PWAのredirect継続性を検証する。
- checks.mjs: `node src/p02b/checks.mjs`。38/38 合格（JS環境、合成claim・模擬ハッシュ/トランザクション/HTTPS応答）。実暗号・Google・GAS・並行lock・iPhoneは未試験。P02aのRSA試験とは別。

## 実機試験前にまとめて行う作業（まだ実施しない）
1. Googleログイン変更および直接TLS方式をレビュー。既存OAuth Web clientに固定redirect URI `https://chicken-nanban-96.github.io/nyanzManager-test/p02b/` を追加する案。既存認証試験は残す。Web clientでPKCE S256の強制が確認できなければ停止。
2. 専用Googleアカウント内の**別の新規Apps Scriptプロジェクト**（新規アカウント不要、Drive権限なし）へCode.gsとmanifestを配置する。以前の試験GASは上書きしない。秘密のclient secret、オフラインCSPRNGで生成した32バイトのbase64url seed、2名の招待メール、client IDはScriptPropertiesのみに入力。GitHub・チャットに秘密を貼らない。初期化関数を所有者が一度実行し、テストユーザー設定を確認。P02B_ENABLE=SYNTHETIC_ONLYを設定するのは承認後。招待は7日間（試験用暫定値）。台帳削除・再初期化・seed再利用禁止。
3. テスト用Web appを所有者実行でデプロイし、公開URLとclient IDだけをpreview/config.jsに設定。Google OAuth redirectを実機確認。実際の猫名・写真・診察データを一切入れない。実2アカウントと許可外アカウント、state/nonce/PKCE不一致、二重code、失効、ログアウト、役割、端末復帰、アクセスの有効期限、Google側権限、通信失敗をまとめて確認。PKCE検証を実際のtoken endpointで確認する。
4. 試験終了後は公開テストを無効化し、試験用認証・セッションを失効させる。G01/G02は合格判定前に証拠確認。G03独立バックアップも別途必要。

## 残課題
実環境なし。Propertiesの9KB/値を考慮し8KB上限・challenge/session各8件・60秒12開始を暫定採用。濫用によるロック/枠占有、並行実行・台帳破損/復旧、秘密管理、永続ログイン、更新/再認証、全API認可、レート制限の耐性、CSP実効性、GitHub Pages同一originリスク、ブラウザ履歴/アクセスログからの短命code漏洩、正式なプライバシー評価は未解決。seed再生成・ローテーションと台帳の原子的な再初期化は未設計。試験であっても新規設定前にレビュー。Googleの本番認証または安全な保存基盤が完成したことを意味しない。

参照: https://openid.net/specs/openid-connect-core-1_0-errata2.html#IDTokenValidation ; https://developers.google.com/identity/openid-connect/openid-connect ; https://developers.google.com/identity/protocols/oauth2/web-server ; https://developers.google.com/apps-script/reference/url-fetch/url-fetch-app ; https://developers.google.com/apps-script/guides/services/quotas （2026-12-21確認）。
