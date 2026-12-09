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
  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 selection:bg-blue-600 selection:text-white">
      {/* ヘッダー（右上にログイン・新規登録ボタン） */}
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
              onClick={() => (isLoggedIn ? onEnterApp() : onOpenAuth('LOGIN'))}
              className="px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white transition"
            >
              ログイン
            </button>
            <button
              type="button"
              onClick={() => (isLoggedIn ? onEnterApp() : onOpenAuth('SIGNUP'))}
              className="px-4 py-2 text-xs sm:text-sm font-bold rounded-lg bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20 transition"
            >
              新規登録
            </button>
          </div>
        </div>
      </header>

      {/* ファーストビュー */}
      <section className="relative overflow-hidden pt-16 pb-20 px-4 border-b border-slate-900">
        <div className="max-w-4xl mx-auto text-center">
          <span className="inline-block bg-blue-600/20 text-blue-300 border border-blue-500/40 text-xs sm:text-sm font-bold px-4 py-1.5 rounded-full mb-6">
            ✨ 初回登録から7日間無料お試し実施中（期間内の解約で0円）
          </span>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight mb-6">
            3人1組の心地よい強制力で
            <br className="hidden sm:inline" />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-emerald-400">
              毎日机に向かう
            </span>
            税理士受験生専用自習室
          </h1>
          <p className="text-slate-300 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed mb-10">
            「1人だとついスマホを見てしまう」「自分の勉強時間が合格ラインに届いているか不安」——
            同じ科目を目指す仲間とつながり、学習時間を可視化するクローズド学習プラットフォームです。
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => (isLoggedIn ? onEnterApp() : onOpenAuth('SIGNUP'))}
              className="w-full sm:w-auto px-8 py-4 rounded-xl bg-gradient-to-r from-blue-600 to-emerald-600 hover:from-blue-500 hover:to-emerald-500 text-white font-extrabold text-base sm:text-lg shadow-xl shadow-blue-900/40 transition"
            >
              {isLoggedIn ? '自習室ロビーへ入る →' : '新規登録して7日間無料で試す →'}
            </button>
            <button
              type="button"
              onClick={() => (isLoggedIn ? onEnterApp() : onOpenAuth('LOGIN'))}
              className="w-full sm:w-auto px-6 py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-sm sm:text-base transition"
            >
              登録済みの方はこちら（ログイン）
            </button>
          </div>
          <p className="text-xs text-slate-400 mt-4">
            ※無料期間終了後は通常プラン 月額 2,000円（税込）／いつでも解約可能
          </p>
        </div>
      </section>

      {/* 受験生の悩み・解決策 */}
      <section className="py-16 px-4 max-w-5xl mx-auto">
        <div className="text-center mb-12">
          <h2 className="text-2xl sm:text-3xl font-extrabold mb-3">こんな悩みはありませんか？</h2>
          <p className="text-slate-400 text-sm sm:text-base">
            長丁場の税理士試験を独りきりで走り切る難しさを仕組みで解決します。
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
            <div className="text-2xl mb-3">📱</div>
            <h3 className="font-bold text-lg mb-2">自宅だとスマホに手が伸びる</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              誰も見ていない環境では集中力が途切れがち。3人1組で手元・姿勢を共有することで、適度な緊張感が生まれます。
            </p>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
            <div className="text-2xl mb-3">📊</div>
            <h3 className="font-bold text-lg mb-2">合格ペースに足りているか不安</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              簿記論・財務諸表論・法人税法など科目ごとの合格者平均ペースと自分の累計時間を自動比較。今の立ち位置が一目でわかります。
            </p>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
            <div className="text-2xl mb-3">💬</div>
            <h3 className="font-bold text-lg mb-2">SNSはノイズや自慢が多くて疲れる</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              本気の税理士受験生だけが集まる専用掲示板だから安心。不快なユーザーへのブロック・通報機能も完備しています。
            </p>
          </div>
        </div>
      </section>

      {/* 提供サービス内容 */}
      <section className="py-16 px-4 bg-slate-900/50 border-y border-slate-900">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <span className="text-blue-400 font-bold text-xs tracking-wider uppercase">FEATURES</span>
            <h2 className="text-2xl sm:text-3xl font-extrabold mt-1">すべての機能が使い放題</h2>
          </div>

          <div className="space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row gap-6 items-start">
              <div className="w-12 h-12 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-2xl shrink-0">
                🎥
              </div>
              <div>
                <h3 className="text-xl font-extrabold mb-2">1. 3人1組オンライン自習室</h3>
                <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
                  同じ受験科目を優先して3人1組でマッチング。「開始前の目標宣言」と「終了時の振り返り」システムで1コマの密度を最大化します。退室時には学習時間が自動記録されます。
                </p>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row gap-6 items-start">
              <div className="w-12 h-12 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-2xl shrink-0">
                📈
              </div>
              <div>
                <h3 className="text-xl font-extrabold mb-2">2. 学習時間管理 ＆ 合格者平均比較</h3>
                <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
                  自習室での学習時間に加え、スキマ時間や予備校での自習も手入力で一元管理。
                  科目別の合格者平均ペースとの比較グラフやリーダーボードで、モチベーションを切らさず継続できます。
                </p>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row gap-6 items-start">
              <div className="w-12 h-12 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-2xl shrink-0">
                ✍️
              </div>
              <div>
                <h3 className="text-xl font-extrabold mb-2">3. 受験生専用掲示板</h3>
                <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
                  日々の学習記録と連動するショート投稿・学習ブログ機能を搭載。理論暗記の工夫や答練の振り返りを同じ目標を持つ仲間と共有できます。
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 料金プラン */}
      <section className="py-16 px-4 max-w-3xl mx-auto">
        <div className="bg-gradient-to-b from-slate-900 to-slate-900/80 border-2 border-blue-600/60 rounded-3xl p-8 sm:p-10 text-center shadow-2xl">
          <span className="inline-block bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold px-3.5 py-1 rounded-full mb-4">
            まずは7日間無料でお試し
          </span>
          <h2 className="text-2xl font-extrabold mb-2">通常プラン（全機能使い放題）</h2>
          <div className="my-6">
            <span className="text-4xl sm:text-5xl font-extrabold text-emerald-400">月額 2,000円</span>
            <span className="text-sm text-slate-400 ml-1">（税込）</span>
          </div>
          <p className="text-sm text-slate-300 max-w-xl mx-auto leading-relaxed mb-8">
            初回登録から<strong>7日間は無料お試し期間（0円）</strong>です。
            無料期間中に解約された場合、料金は一切発生しません。8日目より月額2,000円が自動課金されます。
          </p>
          <button
            type="button"
            onClick={() => (isLoggedIn ? onEnterApp() : onOpenAuth('SIGNUP'))}
            className="w-full sm:w-auto px-10 py-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-base sm:text-lg shadow-lg transition"
          >
            {isLoggedIn ? '自習室へ進む' : '新規登録して無料お試しを始める'}
          </button>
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
                <td className="py-3 text-slate-200">
                  請求があったら遅滞なく開示します
                </td>
              </tr>
              <tr>
                <th className="py-3 pr-4 text-slate-400 font-normal align-top">電話番号</th>
                <td className="py-3 text-slate-200">
                  請求があったら遅滞なく開示します
                </td>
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
