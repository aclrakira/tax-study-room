'use client';

import React from 'react';

interface LandingPageProps {
  isLoggedIn: boolean;
  onOpenAuth: (mode: 'LOGIN' | 'SIGNUP') => void;
  onEnterApp: () => void;
}

export default function LandingPage({
  isLoggedIn,
  onOpenAuth,
  onEnterApp,
}: LandingPageProps) {
  const handleSignupClick = () => {
    if (isLoggedIn) {
      onEnterApp();
    } else {
      onOpenAuth('SIGNUP');
    }
  };

  const handleLoginClick = () => {
    if (isLoggedIn) {
      onEnterApp();
    } else {
      onOpenAuth('LOGIN');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 selection:bg-blue-600 selection:text-white">
      {/* ヘッダー（右上にログイン・新規登録ボタンを常時配置） */}
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="font-extrabold text-base sm:text-lg tracking-tight flex items-center gap-2">
            <span>📚 3人1組オンライン自習室</span>
            <span className="hidden sm:inline-block text-xs font-semibold px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800">
              税理士試験専用
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {isLoggedIn && (
              <span className="hidden md:inline-block text-xs text-emerald-400 font-bold mr-1">
                ● ログイン中
              </span>
            )}
            <button
              type="button"
              onClick={handleLoginClick}
              className="px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white transition"
            >
              ログイン
            </button>
            <button
              type="button"
              onClick={handleSignupClick}
              className="px-4 py-2 text-xs sm:text-sm font-bold rounded-lg bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20 transition"
            >
              新規登録
            </button>
          </div>
        </div>
      </header>

      {/* 導入（問題提起）：読み進めたくなるフック */}
      <section className="pt-14 pb-16 px-4 border-b border-slate-900 bg-gradient-to-b from-slate-900/70 to-slate-950">
        <div className="max-w-3xl mx-auto text-center">
          <span className="inline-block bg-amber-500/15 text-amber-300 border border-amber-500/40 text-xs sm:text-sm font-bold px-4 py-1.5 rounded-full mb-6">
            働きながら・独学・通信講座で税理士試験に挑むあなたへ
          </span>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-snug mb-6">
            毎日テキストを開いているのに、
            <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-emerald-400">
              なぜか勉強時間が積み上がらない
            </span>
            本当の理由をご存知ですか？
          </h1>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-2xl mx-auto mb-8">
            「仕事終わりに机に向かったのに、気づけばスマホを30分見ていた」「今のペースで来年の本試験に本当に間に合うのか分からない」——。
            もし少しでも心当たりがあるなら、そのまま下へ読み進めてください。
          </p>
          <div className="text-xs text-slate-400 animate-bounce">
            ↓ スクロールして「合格する受験生の環境設計」を読む
          </div>
        </div>
      </section>

      {/* 教育ステップ1：基準と機会損失の教育 */}
      <section className="py-16 px-4 max-w-3xl mx-auto border-b border-slate-900">
        <div className="space-y-6">
          <div className="inline-block text-xs font-extrabold tracking-wider text-blue-400 bg-blue-950/60 border border-blue-800/60 px-3 py-1 rounded-md">
            LESSON 01｜時間と機会損失の現実
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight">
            税理士試験で「もう1年」を失うコストは、教材費だけではありません
          </h2>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            税理士試験は、簿記論・財務諸表論で約600〜1,000時間、法人税法や所得税法では1,000時間以上の積み上げが求められる長期戦です。
          </p>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            働きながら挑む社会人にとって、平日夜の1時間・休日の3時間をスマホや迷いで溶かしてしまうことは、単に「その日の勉強が減る」だけでは終わりません。
            1年不合格になれば、<strong>予備校の再受講料だけでなく「税理士として働けたはずの1年分のキャリアと年収差（数百万円）」を丸ごと失う</strong>ことになります。
          </p>
          <div className="bg-slate-900 border-l-4 border-amber-500 rounded-r-xl p-5 text-sm text-slate-200 leading-relaxed">
            最も危険なのは、<strong>「毎日なんとなく机には向かっているが、合格者平均に対して何時間遅れているか把握していない状態」</strong>で本試験の直前期を迎えてしまうことです。
          </div>
        </div>
      </section>

      {/* 教育ステップ2：原因の教育（意志力ではなく環境） */}
      <section className="py-16 px-4 max-w-3xl mx-auto border-b border-slate-900">
        <div className="space-y-6">
          <div className="inline-block text-xs font-extrabold tracking-wider text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-3 py-1 rounded-md">
            LESSON 02｜集中できない本当の原因
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight">
            スマホに手が伸びるのは、あなたの「意志が弱いから」ではありません
          </h2>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            「明日こそは絶対にスマホを触らず2時間やる」と決意しても、翌日の夜にはまた同じことを繰り返してしまう——。
            これはあなたの根性が足りないからではなく、<strong>「誰も見ていない密室で、疲れた脳に自制心を強いる」という環境そのものが人間の脳の仕組みに反しているから</strong>です。
          </p>

          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5">
              <div className="text-rose-400 font-bold text-sm mb-2">✕ 1人きりの自宅学習</div>
              <ul className="text-xs sm:text-sm text-slate-400 space-y-2 leading-relaxed">
                <li>・5分だけ休憩のつもりがSNSで1時間経過</li>
                <li>・難しい論点に詰まるとすぐ手が止まる</li>
                <li>・自分の進度が合っているか常に不安</li>
              </ul>
            </div>
            <div className="bg-slate-900/90 border border-emerald-700/50 rounded-2xl p-5">
              <div className="text-emerald-400 font-bold text-sm mb-2">◎ 他人の目がある強制環境</div>
              <ul className="text-xs sm:text-sm text-slate-200 space-y-2 leading-relaxed">
                <li>・見られている適度な緊張感でスマホを封印</li>
                <li>・「今から60分これをやる」と宣言して即着手</li>
                <li>・同じ科目の仲間と数字で現在地を確認</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 教育ステップ3：無料ツールの限界との比較教育 */}
      <section className="py-16 px-4 max-w-3xl mx-auto border-b border-slate-900">
        <div className="space-y-6">
          <div className="inline-block text-xs font-extrabold tracking-wider text-purple-400 bg-purple-950/60 border border-purple-800/60 px-3 py-1 rounded-md">
            LESSON 03｜無料ツールを組み合わせる落とし穴
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight">
            なぜ「YouTube作業配信・学習記録アプリ・X勉強垢」だけでは足りないのか？
          </h2>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            多くの受験生が無料のツールをいくつも併用していますが、実はそれぞれに決定的な弱点があります。
          </p>

          <div className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="font-bold text-base text-white mb-1">
                1. YouTubeの作業用ライブ配信（Study With Me）
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                画面の向こうは一方通行の動画です。あなたが途中でスマホをいじっても、席を立っても誰にも気づかれないため、最初の数日で強制力が薄れてしまいます。
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="font-bold text-base text-white mb-1">
                2. 一般的な勉強時間記録アプリ
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                「自分が何時間やったか」は記録できますが、<strong>「税理士試験の科目別合格者平均と比べて、今どれだけ足りていないか」</strong>までは教えてくれません。
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="font-bold text-base text-white mb-1">
                3. X（旧Twitter）の勉強アカウント
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                専念組の「今日11時間勉強しました！」という投稿を見て焦ったり、試験制度への愚痴や関係ないトレンドに時間を奪われ、かえってメンタルを消耗する受験生が後を絶ちません。
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 教育ステップ4：解決策の提示（本サービスの3つの仕組み） */}
      <section className="py-16 px-4 bg-slate-900/40 border-b border-slate-900">
        <div className="max-w-4xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="inline-block text-xs font-extrabold tracking-wider text-blue-400 bg-blue-950/60 border border-blue-800/60 px-3 py-1 rounded-md mb-3">
              SOLUTION｜自走できる環境を1つに集約
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight mb-4">
              意志力に頼らず、毎日机に向かい続けるための「3つの仕組み」
            </h2>
            <p className="text-slate-300 text-sm sm:text-base">
              合格に必要な「強制力・客観データ・安全な仲間」を、税理士受験生専用のクローズド空間にすべて揃えました。
            </p>
          </div>

          <div className="space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row gap-6 items-start">
              <div className="w-12 h-12 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-2xl shrink-0">
                🎥
              </div>
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold mb-2">
                  仕組み①：3人1組オンライン自習室（目標宣言 × 振り返り × 自動記録）
                </h3>
                <p className="text-slate-300 text-sm leading-relaxed">
                  同じ受験科目を優先して3人1組でマッチング。大人数ルームの「埋もれ感」や1対1の気まずさがなく、<strong>「今から60分、法人税法の理論サブノートを2題暗記します」</strong>と宣言してスタートすることで、適度な緊張感のもと机に向かえます。退室時は学習時間が自動記録されます。
                </p>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row gap-6 items-start">
              <div className="w-12 h-12 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-2xl shrink-0">
                📈
              </div>
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold mb-2">
                  仕組み②：科目別「合格者平均ペース」リアルタイム比較
                </h3>
                <p className="text-slate-300 text-sm leading-relaxed">
                  簿記論・財務諸表論・法人税法・消費税法など、科目ごとの合格目安ペースとあなたの累計学習時間をグラフで自動比較。
                  「あと何時間積み上げれば合格圏に届くか」が数値で明確になるため、迷いなく日々の学習に集中できます。
                </p>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row gap-6 items-start">
              <div className="w-12 h-12 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-2xl shrink-0">
                ✍️
              </div>
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold mb-2">
                  仕組み③：ノイズを遮断した受験生専用掲示板
                </h3>
                <p className="text-slate-300 text-sm leading-relaxed">
                  本気で合格を目指す税理士受験生だけが集まる専用掲示板を完備。日々の積み上げ報告や答練の振り返りを共有し、不快なユーザーへのブロック・通報機能も備えているため、試験直前期まで穏やかなメンタルを保てます。
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 教育ステップ5：投資対効果とノーリスクオファー（最終CTA・新規会員登録ボタン） */}
      <section id="signup-section" className="py-16 px-4 max-w-3xl mx-auto">
        <div className="text-center mb-8 space-y-3">
          <div className="inline-block text-xs font-extrabold tracking-wider text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-3 py-1 rounded-md">
            FINAL STEP｜1日あたり約66円の環境投資
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight">
            まずは7日間、あなたの学習効率がどう変わるか体感してください
          </h2>
          <p className="text-slate-300 text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
            1日わずか<strong>約66円（月額2,000円）</strong>の環境投資で、毎日のスマホ時間を勉強時間に変え、最短での科目合格を掴み取りましょう。
          </p>
        </div>

        <div className="bg-gradient-to-b from-slate-900 to-slate-900/90 border-2 border-blue-500/70 rounded-3xl p-8 sm:p-10 text-center shadow-2xl">
          <span className="inline-block bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold px-4 py-1.5 rounded-full mb-4">
            🎁 初回登録から7日間無料お試し（期間内の解約で0円）
          </span>
          <h3 className="text-xl sm:text-2xl font-extrabold mb-2">
            通常プラン（全機能使い放題）
          </h3>
          <div className="my-5">
            <span className="text-4xl sm:text-5xl font-extrabold text-emerald-400">
              月額 2,000円
            </span>
            <span className="text-sm text-slate-400 ml-1">（税込）</span>
          </div>

          <ul className="text-left text-xs sm:text-sm text-slate-200 space-y-2.5 max-w-md mx-auto bg-slate-950/60 border border-slate-800 rounded-2xl p-5 mb-8">
            <li>✅ 3人1組オンライン自習室（同科目マッチング・目標宣言・自動記録）</li>
            <li>✅ 科目別の合格者平均ペース比較グラフ ＆ リーダーボード</li>
            <li>✅ 受験生専用掲示板（学習ログ連動投稿・ブロック保護機能付き）</li>
            <li>✅ 7日間の無料期間中に解約すれば請求は一切なし（いつでも解約可）</li>
          </ul>

          <button
            type="button"
            onClick={handleSignupClick}
            className="w-full sm:w-auto px-10 py-4 rounded-xl bg-gradient-to-r from-blue-600 to-emerald-600 hover:from-blue-500 hover:to-emerald-500 text-white font-extrabold text-base sm:text-lg shadow-xl shadow-blue-900/40 transition"
          >
            {isLoggedIn
              ? '自習室ロビーへ入る →'
              : '新規会員登録して7日間無料で始める →'}
          </button>

          <div className="mt-4">
            <button
              type="button"
              onClick={handleLoginClick}
              className="text-xs text-slate-400 hover:text-white underline transition"
            >
              すでにアカウントをお持ちの方はこちら（ログイン）
            </button>
          </div>
        </div>
      </section>

      {/* 特定商取引法に基づく表記 */}
      <section className="py-12 px-4 max-w-3xl mx-auto">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8">
          <h2 className="text-lg font-extrabold mb-4 pb-3 border-b border-slate-800">
            特定商取引法に基づく表記
          </h2>
          <table className="w-full text-xs sm:text-sm text-left border-collapse">
            <tbody className="divide-y divide-slate-800">
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal w-1/3 align-top">販売事業者名</th>
                <td className="py-3 text-slate-200">【ここにお名前または屋号を記入】</td>
              </tr>
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal align-top">所在地</th>
                <td className="py-3 text-slate-200">請求があったら遅滞なく開示します</td>
              </tr>
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal align-top">電話番号</th>
                <td className="py-3 text-slate-200">請求があったら遅滞なく開示します</td>
              </tr>
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal align-top">メールアドレス</th>
                <td className="py-3 text-slate-200">【お問い合わせ用メールアドレスを記入】</td>
              </tr>
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal align-top">販売価格</th>
                <td className="py-3 text-slate-200">通常プラン：月額 2,000円（税込）</td>
              </tr>
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal align-top">商品代金以外の必要料金</th>
                <td className="py-3 text-slate-200">
                  インターネット接続料金、通信料金等はお客様のご負担となります。
                </td>
              </tr>
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal align-top">お支払い方法</th>
                <td className="py-3 text-slate-200">クレジットカード決済（Stripe）</td>
              </tr>
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal align-top">お支払い時期</th>
                <td className="py-3 text-slate-200">
                  初回登録後7日間は無料。8日目に初回決済が行われ、以降は毎月同日に自動課金されます。
                </td>
              </tr>
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal align-top">サービスの提供時期</th>
                <td className="py-3 text-slate-200">決済手続き完了後、直ちにご利用いただけます。</td>
              </tr>
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal align-top">解約・返金について</th>
                <td className="py-3 text-slate-200">
                  プラン管理画面よりいつでも解約可能です。次回更新日の前日までに解約手続きを完了された場合、次回以降の請求は発生しません。日割りによる返金は行っておりません。
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <footer className="text-center text-xs text-slate-500 py-8 border-t border-slate-900">
        &copy; 2026 3人1組オンライン自習室 All Rights Reserved.
      </footer>
    </div>
  );
}
