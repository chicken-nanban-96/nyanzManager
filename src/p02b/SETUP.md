# P02b v0.2 実接続試験の準備・手順

対象は合成データ専用。P02a/P02bの参照試験済み処理を利用する。v0.2の追加部分（GAS所有者用初期化/停止、ブラウザ試験ボタン）は実機未検証。G01/G02/G03は未合格。Google公式OIDC文書およびOIDC Core §3.1.3.7に従う直接HTTPS受信方式を試験する。ブラウザから渡されたID tokenには適用しない。Web clientでPKCEの実際の拒否を確認するまで本番採用しない。

## 一回の設定作業

1. 既存の専用GoogleアカウントでGoogle CloudのNyanz Managerプロジェクトを開く。既存のOAuth Webクライアントの承認済みリダイレクトURIに次の1行を**追加**。既存設定を削除しない。
   https://chicken-nanban-96.github.io/nyanzManager-test/p02b/
   テストユーザーに実際の2人を登録済みか確認。未登録者のみ追加する。必要なスコープはopenid/email/profileのみ。Driveスコープを新たに付与しない。Google側に許可外試験アカウントが未登録の場合、Google側拒否とアプリ側拒否は別の結果として扱う。
2. 同じ専用Googleアカウントで新規のスタンドアロンApps Scriptプロジェクト「Nyanz Manager Auth Test」を作成。既存試験プロジェクトは変更しない。新規 .gs ファイル P02b.gs に gas/p02b/Code.gs の全内容をコピー。既定の myFunction は残してよい。プロジェクト設定でマニフェスト表示をONにし、appsscript.json は同梱内容を設定（PC操作推奨）。外部通信のみ。Driveへの権限を要求したら中止。
3. プロジェクト設定→スクリプトプロパティに次の6項目を登録。値は公開コードやチャットに貼らない。
   - P02B_CLIENT_ID: 既存Web OAuthクライアントID（公開可能）
   - P02B_CLIENT_SECRET: 同じクライアントの秘密値（非公開）
   - P02B_SEED: 端末上のCSPRNGで32バイト生成しbase64url（末尾=なし、43文字）へ変換した独立の秘密。Windows PowerShell例: `$b=New-Object byte[] 32; $r=[System.Security.Cryptography.RandomNumberGenerator]::Create(); $r.GetBytes($b); $r.Dispose(); [Convert]::ToBase64String($b).TrimEnd('=').Replace('+','-').Replace('/','_')`。秘密をチャットや共有端末に残さない。
   - P02B_ADMIN_EMAIL: 管理者の個人Gmail
   - P02B_MEMBER_EMAIL: もう1人の個人Gmail（管理者と別）
   - P02B_ENABLE: SYNTHETIC_ONLY （試験を実施する時だけ）
4. エディタの実行関数で authorizeP02b → 実行・Google許可（外部通信のみ）。initializeP02b → 実行（1回だけ）。既に初期化済みならリセットせず相談。初期招待は7日間有効。初期化後、招待メールの元の設定キーは削除され、制限された台帳内に保持される。
5. デプロイ→新しいデプロイ→ウェブアプリ。実行するユーザー「自分」、アクセスできるユーザー「全員」。これは架空データだけの試験エンドポイント。URLを共有しても秘密鍵・メール・トークンは共有しない。新規Web app URL（/exec）と公開クライアントIDだけを連絡。試験ページconfig.jsを更新するまでログインボタンは無効。

## 実試験（設定後）

- 通常Safariで管理者と一般ユーザーがそれぞれログイン、権限確認、ログアウト。コピーした結果には認証コード・メール・トークンを含めない。
- 管理者はadmin.members成功、一般はFORBIDDEN。双方の他人設定、役割偽装、未認証、偽セッション、未実装完全削除、認可コード再送は拒否。ログアウト後の旧セッション拒否。
- 同じブラウザと同じアカウントで正常ログイン成功とPKCE拒否試験を対照。拒否試験はGoogleに渡すchallengeを別乱数から生成し、元verifierで交換する。成功してはならない。拒否結果だけではGoogle側のPKCE強制を断定しない。ネットワーク障害等との識別、実際の交換結果を追加検証する。
- 許可外アカウント、実際のiPhoneホーム画面起動・再開、権限変更、期限切れ、同時利用、通信切断は追加検証。リロードでセッションを失う暫定方式であり長期ログインは未達。
- 試験後は所有者がdisableP02bを実行して有効化キー削除、challenge/session失効。必要に応じてデプロイを停止。既存の試験は残す。

## 注意

現時点でGoogle設定、GAS作成・デプロイ、実際の本人確認は未実施。テスト用公開Pagesのconfigは空で配信する。Googleの署名検証方式の変更とF20正式確定、本番セキュリティレビューは別。先行試験で確認したのは模擬ロジック38件のみ。実記録は禁止。新規サービスや課金なし。GASの実行・編集はGitHub連携だけでは操作できないため本人の設定が必要。
