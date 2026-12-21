# 認証API・セキュリティ詳細設計 差分 v0.2
2026-12-21｜ADR-001承認反映。API v0.1のsession.challenge/loginおよびセキュリティv0.1 §2の本人確認、§3.1、SEC02、G01の署名方式に関する記述を本差分で優先。その他の認可表・保護対象・ゲートは維持。

| action | 入力 | 成功応答 |
|---|---|---|
| session.challenge | codeChallenge（PKCE S256） | state, nonce, expiresAt, clientId, redirectUri |
| session.login | state, code, verifier | user, session, expiresAt |
| session.me / session.logout | 有効なアプリセッション、空payload | 本人情報／失効結果 |

ブラウザでCSPRNGからverifierを生成し、challengeを送信。GASは短命のstate/nonceとverifierハッシュ照合情報を保存。Google認可要求にstate/nonce/PKCE S256を束縛し、callbackでstate一致、期限、保管情報を検査。認可コードはURLから除去。GASはchallengeを原子的に消費し、固定Google HTTPS token endpointへコードを交換する。証明書検証有効、redirect拒否、固定client/redirect、client secretはサーバーのみ。応答の構造・alg・issuer・audience・azp・有効期限・iat・nonce・sub・email_verifiedを検査。直接受信経路に限るOIDC §3.1.3.7のTLS代替を認証方式候補とする。一般JWT・ブラウザ由来ID tokenは拒否、tokeninfo本番禁止。署名を暗号学的に検証したと表現しない。直接経路の信頼条件が崩れる場合はfail closedとし、方式再評価。標準署名検証の追加評価も可。
初回Gmail招待完全一致・期限・一回限りを検証し、issuer/subに固定。セッションは短命・HMAC導出・ハッシュ保存・現行権限を毎回照合。ログアウト、端末解除、全失効、再認証、秘密交換、復旧を実装検証する。本人別3件は試験用暫定値。永続bearer禁止。Google access/refresh tokenをアプリへ渡さない。
SEC02/G01は署名検証の有無だけではなく、直接取得経路の固定・TLS検証・外部JWT受理禁止・claim/challenge/PKCE検査・全API認可・失効・濫用・秘密保護・配信保護の検証を必須とする。既存のG01〜G03実データ禁止条件を維持する。試験診断情報は本番APIへ含めない。
