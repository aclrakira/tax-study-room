'use client';

import React, { useState } from 'react';

interface Props {
  userId: string;
  email: string;
  planStatus: 'NONE' | 'TRIAL' | 'ACTIVE' | 'EXPIRED';
  trialEndsAt?: string | null;
  stripeCustomerId?: string | null;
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

  if (planStatus === 'TRIAL' || planStatus === 'ACTIVE') {
    return (
      <div>
        <div className="max-w-5xl mx-auto bg-slate-900 border border-slate-700 text-slate-300 text-xs px-4 py-2 rounded-lg mb-4 flex flex-wrap justify-between items-center gap-2">
          <span>
            {planStatus === 'TRIAL' && trialEndsAt ? (
              <>
                🎁 <strong className="text-amber-300">7日間無料お試し期間中</strong>（終了予定：{new Date(trialEndsAt).toLocaleDateString('ja-JP')} ／ 以降は通常プラン 月額2,000円）
              </>
            ) : (
              <>✅ <strong className="text-emerald-400">通常プラン（月額2,000円）有効</strong></>
            )}
          </span>
          {stripeCustomerId && (
            <button
              onClick={async () => {
                const res = await fetch('/api/stripe/portal', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ stripeCustomerId }),
                });
                const data = await res.json();
                if (data.url) window.location.href = data.url;
              }}
              className="underline text-slate-300 hover:text-white"
            >
              お支払い管理・解約手続き
            </button>
          )}
        </div>
        {children}
      </div>
    );
  }

  const handleStartTrial = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, email }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        alert('決済画面の作成に失敗しました：' + data.error);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto my-8 p-8 bg-slate-900 text-white rounded-2xl border border-slate-700 text-center space-y-6">
      <div className="inline-block px-3 py-1 bg-emerald-500/20 text-emerald-300 text-xs font-bold rounded-full">
        初回登録限定・7日間0円トライアル
      </div>
      <h2 className="text-2xl font-bold">
        3人1組オンライン自習室 通常プラン
      </h2>
      <div className="py-4 bg-slate-800 rounded-xl">
        <div className="text-sm text-slate-400">最初の7日間は完全無料</div>
        <div className="text-4xl font-extrabold mt-1">
          月額 2,000<span className="text-lg font-normal">円（税込）</span>
        </div>
        <div className="text-xs text-slate-400 mt-1">
          ※無料期間中にマイページから解約すれば料金は一切かかりません
        </div>
      </div>

      <ul className="text-left text-sm text-slate-300 space-y-2.5 bg-slate-800/50 p-5 rounded-xl">
        <li>✅ <strong>3人1組の強制力自習室</strong>（同科目優先マッチング・カメラ常時ぼかし）</li>
        <li>✅ <strong>合格者平均とのリアルタイム比較</strong>（科目別ペース・達成率）</li>
        <li>✅ <strong>受験生専用クローズドSNS</strong>（X方式つぶやき・学習ブログ）</li>
        <li>✅ <strong>雑談部屋・オリジナル科目ルーム</strong> の作成＆入室使い放題</li>
      </ul>

      <button
        onClick={handleStartTrial}
        disabled={loading}
        className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 font-bold rounded-xl text-base shadow-lg transition"
      >
        {loading ? 'Stripe決済画面へ移動中...' : '7日間無料で自習室を使ってみる'}
      </button>
    </div>
  );
}
