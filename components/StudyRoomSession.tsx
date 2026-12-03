'use client';

import React, { useEffect, useRef, useState } from 'react';

type Phase = 'DECLARE' | 'STUDYING_MUTED' | 'REFLECT';

interface Member {
  id: string;
  name: string;
  subject: string;
  targetYear: number;
  fiscalHours: number;
  streakDays: number;
  title: string;
  goal: string;
  isFirstTime: boolean;
}

export default function StudyRoomSession({
  roomMode = 'RANDOM',
  chatTheme = '',
  onCompleteAndRecord,
  onBlockUser,
}: {
  roomMode: 'RANDOM' | 'ORIGINAL' | 'CHAT';
  chatTheme?: string;
  onCompleteAndRecord: (minutes: number) => void;
  onBlockUser: (targetUserId: string, isReport: boolean) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [phase, setPhase] = useState<Phase>('DECLARE');
  const [myGoal, setMyGoal] = useState('');
  const [reflection, setReflection] = useState('');
  const [achieved, setAchieved] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [members] = useState<Member[]>([
    {
      id: 'u1',
      name: 'あなた',
      subject: '簿記論',
      targetYear: 2027,
      fiscalHours: 312,
      streakDays: 14,
      title: '朝活の鉄人',
      goal: '',
      isFirstTime: true,
    },
    {
      id: 'u2',
      name: 'たなか（簿財）',
      subject: '簿記論',
      targetYear: 2027,
      fiscalHours: 420,
      streakDays: 29,
      title: '理論暗記マスター',
      goal: '総合問題の第1問・第2問を50分で解き切る',
      isFirstTime: true,
    },
    {
      id: 'u3',
      name: 'さとう（法人）',
      subject: '法人税法',
      targetYear: 2027,
      fiscalHours: 510,
      streakDays: 7,
      title: '週末追い込み勢',
      goal: '減価償却の別表十六の計算演習を2周する',
      isFirstTime: false,
    },
  ]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: true })
      .then((s) => {
        stream = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      })
      .catch(() => {});
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (phase !== 'STUDYING_MUTED') return;
    const timer = setInterval(() => setElapsedSeconds((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const handleStartStudy = () => {
    if (!myGoal.trim()) return alert('ルーム終了までにやることを宣言してください。');
    setIsMuted(true);
    setPhase('STUDYING_MUTED');
  };

  const handleLeaveRoom = () => {
    const studiedMinutes = Math.max(1, Math.round(elapsedSeconds / 60));
    onCompleteAndRecord(studiedMinutes);
  };

  return (
    <div className="max-w-5xl mx-auto p-6 bg-slate-900 text-white rounded-2xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-700 pb-4">
        <div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-blue-600">
            {roomMode === 'RANDOM' && 'ランダムマッチング（同科目優先）'}
            {roomMode === 'ORIGINAL' && 'オリジナルルーム（科目募集）'}
            {roomMode === 'CHAT' && `雑談部屋：${chatTheme || '息抜きトーク'}`}
          </span>
          <h2 className="text-xl font-bold mt-2">
            {phase === 'DECLARE' && '① 開始前宣言フェーズ（初対面がいる場合は自己紹介）'}
            {phase === 'STUDYING_MUTED' && '② 集中自習中（宣言完了・自動ミュート中）'}
            {phase === 'REFLECT' && '③ 終了反省フェーズ（目標達成の振り返り）'}
          </h2>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-400">今回の自習経過</div>
          <div className="text-2xl font-mono font-bold text-emerald-400">
            {Math.floor(elapsedSeconds / 60)}分 {elapsedSeconds % 60}秒
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {members.map((m, idx) => (
          <div key={m.id} className="bg-slate-800 rounded-xl p-4 border border-slate-700 flex flex-col justify-between">
            <div className="relative h-44 bg-slate-950 rounded-lg overflow-hidden mb-3 flex items-center justify-center">
              {idx === 0 ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover blur-md scale-110"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-blue-900/50 to-slate-800 blur-md flex items-center justify-center">
                  <span className="text-4xl">📚</span>
                </div>
              )}
              <span className="absolute top-2 left-2 text-[11px] bg-black/60 px-2 py-0.5 rounded">
                🔒 カメラ常時ぼかしON
              </span>
              <span className="absolute top-2 right-2 text-[11px] bg-black/60 px-2 py-0.5 rounded">
                {idx === 0 ? (isMuted ? '🔇 ミュート' : '🎙️ 発言可') : '🔇 ミュート'}
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-white">{m.name}</span>
                <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded font-semibold">
                  🏅 {m.title}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-slate-300 bg-slate-900/70 p-2 rounded">
                <div>科目：<strong className="text-blue-300">{m.subject}</strong></div>
                <div>目標：<strong>{m.targetYear}年度</strong></div>
                <div>今年度：<strong>{m.fiscalHours}時間</strong></div>
                <div>連続入室：<strong className="text-emerald-400">{m.streakDays}日</strong></div>
              </div>
              <div className="p-2 bg-slate-700/50 rounded text-slate-200">
                <span className="text-slate-400">今回の宣言：</span>
                {idx === 0 ? (myGoal || '（未宣言）') : m.goal}
              </div>
            </div>

            {idx !== 0 && (
              <div className="mt-3 pt-2 border-t border-slate-700 flex justify-end gap-2">
                <button
                  onClick={() => onBlockUser(m.id, false)}
                  className="text-[11px] text-slate-400 hover:text-white underline"
                >
                  ブロック
                </button>
                <button
                  onClick={() => onBlockUser(m.id, true)}
                  className="text-[11px] text-rose-400 hover:text-rose-300 underline"
                >
                  通報してブロック
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {phase === 'DECLARE' && (
        <div className="bg-slate-800 p-4 rounded-xl border border-blue-500/40 space-y-3">
          <p className="text-sm text-blue-200">
            💡 初対面のメンバーがいます。マイクONで軽く自己紹介し、終了までにやることを宣言してください（宣言後に自動ミュートになります）。
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={myGoal}
              onChange={(e) => setMyGoal(e.target.value)}
              placeholder="例：簿記論の個別問題集を15ページ進める！"
              className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-600 text-sm"
            />
            <button
              onClick={handleStartStudy}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-500 font-bold rounded-lg text-sm"
            >
              宣言してミュート開始
            </button>
          </div>
        </div>
      )}

      {phase === 'STUDYING_MUTED' && (
        <div className="flex justify-between items-center bg-slate-800 p-4 rounded-xl">
          <span className="text-sm text-slate-300">
            宣言通り集中しましょう。終了時間が来たら反省フェーズへ進みます。
          </span>
          <button
            onClick={() => {
              setIsMuted(false);
              setPhase('REFLECT');
            }}
            className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 font-bold rounded-lg text-sm"
          >
            終了して目標達成を反省する
          </button>
        </div>
      )}

      {phase === 'REFLECT' && (
        <div className="bg-slate-800 p-4 rounded-xl border border-emerald-500/40 space-y-3">
          <div className="flex items-center gap-4 text-sm">
            <span>宣言した目標は達成できましたか？</span>
            <label className="flex items-center gap-1">
              <input type="radio" checked={achieved} onChange={() => setAchieved(true)} /> 達成できた
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" checked={!achieved} onChange={() => setAchieved(false)} /> 未達・次回リベンジ
            </label>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="一言振り返り（例：予定通り完了！次は理論暗記をやります）"
              className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-600 text-sm"
            />
            <button
              onClick={handleLeaveRoom}
              className="px-5 py-2 bg-amber-600 hover:bg-amber-500 font-bold rounded-lg text-sm"
            >
              退室して学習時間を自動記録
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
