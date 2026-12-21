# P02 ホーム画面起動試験 v0.1
2026-12-21。試験専用、実データ禁止。
## 直前の結果
v0.2 再認証: OK、admin、同一認可コード再送拒否。login_hint付きprompt=noneの実機成功を報告。Safariでの成功であり、ホーム画面アプリ・完全終了後の成功は未確認。
## 追加試験
launch-v01.htmlをホーム画面に追加、起動後にGmailを入力し、端末内保存へ明示同意して再認証。manifest display standalone、scopeは既存callbackを含む。初回成功時のみ自動起動設定を有効化。完全終了して再起動したときに保存済みhintとGoogleのログイン状態を利用しprompt=noneを1回試す。callback時に端末設定を一旦停止し、成功かつstandaloneなら再有効化。失敗時は停止し、設定画面で手動再試行または選択画面を経由。ログアウト時は端末設定消去。別のGoogleアカウントでadmin以外の結果になった場合は拒否し失効試行。通常member試験はSafariで従来通り可能。
保存する情報はGmailと自動再認証フラグのみ（localStorage）。メールは個人情報で、同一originコードから読み出せる。試験用の明示同意・消去操作を備える。本番は個人メールを長期保存する設計として確定しない。Google sub等の候補とorigin分離を別途評価。Googleへのhintは認可要求にだけ付ける。アプリのセッションtoken、Google access/refresh tokenは永続保存しない。既存の短命state/verifierはsessionStorage。GAS・redirect URI変更なし。外部遷移がSafariへ出る場合やstorage非共有は未達として記録する。PWAを開き直してもブラウザがページを復元するだけの場合は結果を区別する。自動再認証のたびに新しい短期セッションが発行され、強制終了した旧セッションは期限まで残り得る。今回の試験は少数回に限る。全端末失効・セッション枠回復は別途設計。
## 確認
2 JSファイルの構文解析成功。実機・フロー全体は未試験。配信試験repo commit ebab8d8a0181b85946e8909cc759a567f37ecfe6。一般利用者の試験およびG01/G02未完。G03別途。
参照: https://developers.google.com/identity/openid-connect/openid-connect ; https://webkit.org/blog/13878/ ; https://webkit.org/blog/14787/webkit-features-in-safari-17-2/ （2026-12-21確認）。
