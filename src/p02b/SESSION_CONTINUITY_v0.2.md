# P02 再認証試験 v0.2（2026-12-21）
v0.1実機: callbackに戻ったが「試験通信または認証に失敗」。原因不明、未達。
v0.2: Google errorを許可リスト内の種別のみ表示し、state/期限/一時保存/コード欠落/GAS通信と拒否を区別。state不一致時はGoogle errorを信用しない。生code/state/nonce/verifier/email/token/error_descriptionを出力しない。診断関数の合成9ケース合格。実機未確認。
任意login_hintはGoogleへの認可要求だけに使用し、アプリ保存・GAS送信なし。今回の再認証はadminを期待し別roleなら失効を試行し拒否。通常member試験は従来通り。処理中表示追加。固定redirect/PKCE/nonce/state維持、GAS変更なし。Google側の状態次第では再認証不可。PWA完全終了後の継続性、永続ログインは未達。試験repo commit 4234da0eb7c02516b136af8bef938f60a31ef0fa。
参考: https://developers.google.com/identity/openid-connect/openid-connect ; https://openid.net/specs/openid-connect-core-1_0.html （2026-12-21確認）
