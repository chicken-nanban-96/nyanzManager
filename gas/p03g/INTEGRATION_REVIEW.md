# P03g 接続試験候補（未配備・架空データのみ）

## 停止条件
P03gはGoogle認証とP03f保存基盤の統合候補。実Googleアカウントを認証に利用する場合も、アプリ内の記録は架空のみ。本番・既存P02b/P03f・公開v0.1.33を変更しない。署名検証を完了したID token方式ではない。P02bと同じOIDC Core §3.1.3.7の固定HTTPS token endpoint直接受信例外を試験候補として継承し、issuer/aud/azp/exp/iat/nonce/sub/email_verifiedと招待、PKCE、state、code一度限りを検査する。Googleは署名検証を案内しているため本番認証の採用は別途安全審査。実Google token endpoint/CORS/redirect、実Drive、Safari/PWA、容量・性能、濫用、緊急停止の実機確認は未実施。

参照: https://openid.net/specs/openid-connect-core-1_0-errata2.html#IDTokenValidation / https://developers.google.com/identity/openid-connect/openid-connect / https://developers.google.com/apps-script/guides/content （2026-12-22参照）。

## 所有者操作が必要になる実試験手順（まだ有効化・配備しない）
1. 専用GoogleアカウントのMy Driveに、既存P03fと別の空の非公開フォルダ `NyanzManager-P03g-SYNTHETIC` を作成。新規のApps Scriptプロジェクトにこのディレクトリの生成済みCode.gsとappsscript.jsonのみを配置。生成元HttpCandidate.gsを重ねて貼らない。
2. Google Cloud OAuth Web clientの試験用redirect URI `https://chicken-nanban-96.github.io/nyanzManager-test/connected/` を設定。以前の認証試験を維持。専用新規client推奨。試験用Google同意画面・許可テストユーザー2名を確認。client secretやseedはチャット/GitHubへ貼らない。
3. 新規GASのScript Propertiesに P03G_ENABLE=SYNTHETIC_ONLY, P03G_ROOT_ID（上記新規フォルダID）, P03G_CLIENT_ID, P03G_CLIENT_SECRET, P03G_SEED（新規CSPRNG 32バイトbase64url 43文字）, P03G_ADMIN_EMAIL, P03G_MEMBER_EMAIL（2名の異なるGmail）を設定。P03G_HTTP_ENABLEは設定しない。
4. 所有者がinitializeP03gを1回実行。Drive権限は専用アカウントのみで承認。INITIALIZED_HTTP_DISABLEDが期待値。失敗時は再実行/プロパティ削除/フォルダ再利用をせず原因調査。成功後、招待メールは認証台帳に移動し一時入力プロパティを消去する。
5. 所有者レビュー後のみ、P03g Webアプリの専用試験デプロイを作成。所有者実行で、公開HTTP入口は認証済みアプリセッションのみデータ取得可能（匿名challenge/login以外の操作にはトークン必須）。公開側にはclient IDと専用API URLだけ設定する。src/connected/index.htmlと依存app等を試験repoの新規接続パスへ整合した版として配備する必要がある。configは現在enabled:false。既存v0.1.33を上書きしないこと。別版のモジュール混在を避ける配備方法を事前検証する。
6. P03G_HTTP_ENABLE=SYNTHETIC_ONLYは明示許可後のみ。Googleログイン、許可外アカウント、共有記録・本人設定/下書き・添付、実iPhoneの通信/認証/失効を一括確認。資格情報・認可code・メール・folder IDを出力/報告しない。
7. 終了後は所有者のdisableP03gを実行しHTTP無効・全セッション/保留challenge消去を確認。その後P03G_ENABLE削除、必要に応じWebデプロイの無効化。記録や認証結合台帳は保持。専用試験以外へ切り替えるモードはない。

## 開発検証
- tests/p03g-auth-checks.mjs: 合成Google claimと実Node SHA/HMACで2名結合・不正拒否
- tests/p03g-http-checks.mjs: 生成GASを模擬Drive/Properties/UrlFetchで実行
- tests/p03g-browser-auth-checks.mjs: 短命state/verifier、callback消費、固定送信先、外部redirect拒否、再送なし
- GASのContentServiceは一時的googleusercontent URLへredirectする。ブラウザtransportは固定script.google.com endpointへのcredentialなしtext/plain POSTとGoogleの想定出力先のみ応答採用。CORSと実redirect経路は実機未確認。fetchのredirect追跡自体はブラウザに委ねるため、応答先の検査は転送前の制御ではない。Google通信に関する安全性の確認が必要。
- OAuthセッションはメモリのみ、再読込/ページ離脱後の自動再認証は未実装。P02b既存の自動再認証試験は別。P03g実機試験に含めて設計確認する。
