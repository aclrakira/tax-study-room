'use client';

import React, { useState } from 'react';

interface Props {
  userId: string;
  email: string;
  planStatus: 'NONE' | 'TRIAL' | 'ACTIVE' | 'EXPIRED';
  trialEndsAt: string | null;
  stripeCustomerId: string | null;
  children: React.ReactNode;
}

export default function SubscriptionGate({
  userId,
  email,
  planStatus,
  trialEndsAt,
  stripeCustomerId,
  children,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleStartCheckout = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '決済画面の作成に失敗しました');
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenPortal = async () => {
    if (!stripeCustomerId) {
      alert('決済情報が見つかりません。Stripeダッシュボードまたはお問い合わせよりご連絡ください。');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/stripe/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerId: stripeCustomerId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '管理画面を開けませんでした');
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (planStatus === 'TRIAL' || planStatus === 'ACTIVE') {
    return (
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-2xs">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              {planStatus === 'TRIAL' ? '🎁 7日間無料お試し中' : '✅ 通常プラン有効'}
            </span>
            {planStatus === 'TRIAL' && trialEndsAt && (
              <span className="text-slate-600">
                無料期間終了予定: {new Date(trialEndsAt).toLocaleDateString('ja-JP')}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleOpenPortal}
            disabled={loading}
            className="text-slate-600 hover:text-blue-600 font-bold underline"
          >
            プラン確認・解約手続き
          </button>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto my-8 bg-white border-2 border-blue-600 rounded-3xl p-8 text-slate-900 shadow-xl space-y-6">
      <div className="text-center space-y-2">
        <span className="inline-block bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold px-3.5 py-1 rounded-full">
          🎁 初回登録から7日間無料お試し（期間内の解約で0円）
        </span>
        <h2 className="text-2xl font-extrabold text-slate-900">通常プラン（全機能使い放題）</h2>
        <div className="pt-2">
          <span className="text-4xl font-extrabold text-blue-600">月額 2,000円</span>
          <span className="text-sm text-slate-500 ml-1">（税込）</span>
        </div>
      </div>

      <ul className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2.5 text-xs sm:text-sm text-slate-700">
        <li>✅ 3人1組オンライン自習室（同科目マッチング・目標宣言・自動記録）</li>
        <li>✅ 科目別の合格者平均ペース比較グラフ ＆ リーダーボード</li>
        <li>✅ 受験生専用掲示板（学習ログ連動投稿・ブロック保護機能付き）</li>
        <li>✅ 7日間の無料期間中に解約すれば請求は一切発生しません</li>
      </ul>

      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl">
          {errorMsg}
        </div>
      )}

      <button
        type="button"
        onClick={handleStartCheckout}
        disabled={loading}
        className="w-full py-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-extrabold text-base shadow-md transition"
      >
        {loading ? '決済ページへ移動中...' : '7日間無料お試しを申し込む（クレジットカード登録）'}
      </button>

      <p className="text-[11px] text-slate-500 text-center leading-relaxed">
        ※決済には世界標準の安全な決済システム「Stripe」を使用しています。8日目より月額2,000円（税込）が自動課金されます。
      </p>
    </div>
  );
}
