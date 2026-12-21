# P02 ログイン継続性の比較と試験 v0.1
2026-12-21。架空データ専用。F20変更・本番G01/G02未承認。既存P02b本体/GASは変更しない。

## 比較
- HttpOnly/Secure Cookie: 一般的なBFFなら候補。しかしGAS TextOutputは任意のSet-Cookie/ヘッダーを設定する公開APIを提供せず、script.googleusercontent.comへredirectされる。GitHub Pagesとは別originでSafariのthird-party cookie制限もある。この構成での実装可能性は未確認。無理に回避しない。
- Google OIDC prompt=none: Googleに有効なログイン状態と同意がある場合のみ、アカウント選択や同意画面を出さず認可コードを得る可能性がある。トップレベル遷移、固定redirect、既存state/nonce/PKCEを維持。Googleの状態がない、複数アカウント、PWAのCookie分離等では失敗しうる。Googleが選んだsubが既存登録と一致することを毎回確認する。意図しない別の許可済み利用者への切替を防ぐため本番では端末の期待userIdと照合し、明示的なアカウント切替を要求する。アプリ内ログアウト後の自動再ログインは禁止し、明示操作で再開する。
- 長寿命bearerをlocalStorage/IndexedDBへ保存: 同一originのXSS/試験コードで取得されるため不採用。Google refresh tokenの保持だけでも端末と利用者の再紐付け問題は解決しない。Google API offline権限不要。
- 非抽出CryptoKeyをIndexedDBへ保存し端末鍵でchallenge署名: 将来の比較候補。鍵素材のexport防止は可能だが同一originの任意コードによる署名利用は防げない。GASでの標準署名検証、失効、端末登録、再認証、保存消失、PWAの実機確認が必要。現時点では採用しない。
- WebAuthn/passkey: ユーザー確認・RP ID・origin固定、復旧、GAS側の標準検証、同一originのリスクを別検討。単にFace IDが使えるという理由で採用確定しない。

## 最小追加試験
別ページ resume-v01.html と resume-v01.js を公開。ボタンを押したときだけGoogle prompt=none を要求する。従来のcallbackを利用し、新しいredirect URIやGASデプロイ、サービス契約なし。Google access/refresh tokenを永続保存しない。sessionStorageは既存の短命state/verifierのみ。通常ログインが残っていないと失敗する。成功時は旧画面で役割を確認し明示ログアウト。失敗時は通常ログインへ。旧画面のcallbackがGoogleエラー種別をまとめて表示するため、失敗理由を特定できない場合あり。
これは自動ログイン本番機能ではなく、SafariでGoogleの状態を再利用できるかの一回限りの試験。PWAを完全終了して再起動、別アカウント状態、Google側ログアウト、アプリ明示ログアウト、失効、端末紛失は別途。OAuthの遷移がPWA外へ出る可能性、sessionStorage引継ぎを要検証。成功しても永続ログイン要件の合格ではない。
既存P02bのmember試験を優先・保留可能。G01/G02未完、実記録投入禁止。

## 公式参照
- https://developers.google.com/identity/openid-connect/openid-connect
- https://developers.google.com/identity/protocols/oauth2/web-server
- https://developers.google.com/apps-script/reference/content/text-output
- https://webkit.org/tracking-prevention/
- https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto
- https://openid.net/specs/openid-connect-core-1_0-errata2.html#IDTokenValidation
