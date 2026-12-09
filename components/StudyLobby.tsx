'use client';

import React, { useState } from 'react';

export interface ActiveRoom {
  id: string;
  title: string;
  subject: string;
  mode: 'STUDY' | 'CHAT';
  durationMinutes: number;
  zoomUrl: string;
  members: {
    userId: string;
    displayName: string;
    studySubject: string;
    goalText?: string;
  }[];
}

interface Props {
  userId: string;
  userName: string;
  userSubject: string;
  blockedUserIds: string[];
  onJoinRoom: (room: ActiveRoom) => void;
}

const DEFAULT_ZOOM_URL = process.env.NEXT_PUBLIC_DEFAULT_ZOOM_URL || 'https://zoom.us/';

export default function StudyLobby({
  userId,
  userName,
  userSubject,
  blockedUserIds,
  onJoinRoom,
}: Props) {
  const [selectedMode, setSelectedMode] = useState<'STUDY' | 'CHAT'>('STUDY');
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [customZoomUrl, setCustomZoomUrl] = useState<string>('');
  const [showHelp, setShowHelp] = useState(false);

  const sampleRooms: ActiveRoom[] = [
    {
      id: 'room-study-1',
      title: `${userSubject} 集中自習ルーム A`,
      subject: userSubject,
      mode: 'STUDY',
      durationMinutes: 60,
      zoomUrl: DEFAULT_ZOOM_URL,
      members: [
        {
          userId: 'peer-1',
          displayName: 'サトウ（大原通信）',
          studySubject: userSubject,
          goalText: '総合計算問題集の個別論点を3題解き切る！',
        },
        {
          userId: 'peer-2',
          displayName: 'ヤマダ（社会人受験）',
          studySubject: userSubject,
          goalText: '理論サブノート2題の暗記と柱挙げ確認',
        },
      ],
    },
    {
      id: 'room-chat-1',
      title: '休憩・情報交換 雑談ルーム',
      subject: '全科目共通',
      mode: 'CHAT',
      durationMinutes: 30,
      zoomUrl: DEFAULT_ZOOM_URL,
      members: [
        {
          userId: 'peer-3',
          displayName: 'タカハシ（簿財組）',
          studySubject: '簿財同時学習',
        },
      ],
    },
  ];

  const handleQuickMatch = () => {
    const zoomUrl = customZoomUrl.trim() || DEFAULT_ZOOM_URL;
    const filteredPeers =
      selectedMode === 'STUDY'
        ? [
            {
              userId: 'peer-1',
              displayName: 'サトウ（大原通信）',
              studySubject: userSubject,
              goalText: '総合計算問題集の個別論点を3題解き切る！',
            },
            {
              userId: 'peer-2',
              displayName: 'ヤマダ（社会人受験）',
              studySubject: userSubject,
              goalText: '理論サブノート2題の暗記と柱挙げ確認',
            },
          ].filter((m) => !blockedUserIds.includes(m.userId))
        : [
            {
              userId: 'peer-3',
              displayName: 'タカハシ（簿財組）',
              studySubject: '簿財同時学習',
            },
          ].filter((m) => !blockedUserIds.includes(m.userId));

    onJoinRoom({
      id: `room-${Date.now()}`,
      title:
        selectedMode === 'STUDY'
          ? `${userSubject} 3人1組オンライン自習室`
          : '受験生休憩・雑談ルーム',
      subject: selectedMode === 'STUDY' ? userSubject : '全科目共通',
      mode: selectedMode,
      durationMinutes,
      zoomUrl,
      members: [
        {
          userId,
          displayName: userName,
          studySubject: userSubject,
        },
        ...filteredPeers,
      ],
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* メインマッチングカード */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm relative">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <span className="inline-block text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 mb-2">
              同科目優先マッチング
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              3人1組オンライン自習室 ロビー
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowHelp(!showHelp)}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-extrabold text-sm flex items-center justify-center shrink-0"
            title="自習室の使い方解説"
          >
            ？
          </button>
        </div>

        {showHelp && (
          <div className="mb-5 p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs sm:text-sm text-slate-800 space-y-1.5 leading-relaxed">
            <div className="font-extrabold text-blue-800">💡 オンライン自習室の使い方</div>
            <p>・<strong>自習部屋：</strong>入室後に「今回の目標宣言」を入力するとZoom入室ボタンが有効になります。退室時に振り返りを記録すると学習時間が自動加算されます。</p>
            <p>・<strong>雑談部屋：</strong>勉強の合間の息抜きや情報交換用です。目標宣言・振り返りなしで気軽に入退室できます（学習時間には加算されません）。</p>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3 mb-5">
          <button
            type="button"
            onClick={() => setSelectedMode('STUDY')}
            className={`p-4 rounded-xl border-2 text-left transition ${
              selectedMode === 'STUDY'
                ? 'border-blue-600 bg-blue-50/60'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="font-extrabold text-sm text-slate-900">
              📚 集中自習部屋（3人1組・自動時間記録）
            </div>
            <p className="text-xs text-slate-600 mt-1">
              目標宣言＋振り返りシステム付き。退室時に学習時間が自動記録されます。
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSelectedMode('CHAT')}
            className={`p-4 rounded-xl border-2 text-left transition ${
              selectedMode === 'CHAT'
                ? 'border-emerald-600 bg-emerald-50/60'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="font-extrabold text-sm text-slate-900">
              ☕ 休憩・雑談部屋（宣言なしで自由入退室）
            </div>
            <p className="text-xs text-slate-600 mt-1">
              勉強の合間の息抜き・情報交換用ルームです（目標宣言・振り返り不要）。
            </p>
          </button>
        </div>

        <div className="grid sm:grid-cols-2 gap-4 mb-6">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              1コマの予定時間
            </label>
            <select
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
            >
              <option value={30}>30分（スキマ時間集中）</option>
              <option value={50}>50分（ポモドーロ1セット）</option>
              <option value={60}>60分（標準1コマ）</option>
              <option value={90}>90分（答練・総合問題演習）</option>
              <option value={120}>120分（本試験形式通し演習）</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              自習室用 Zoom URL（任意・空欄時は標準ルーム）
            </label>
            <input
              type="url"
              value={customZoomUrl}
              onChange={(e) => setCustomZoomUrl(e.target.value)}
              placeholder="https://zoom.us/j/..."
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleQuickMatch}
          className="w-full py-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-base shadow-sm transition"
        >
          {selectedMode === 'STUDY'
            ? `「${userSubject}」の3人1組自習室へ入室する →`
            : '休憩・雑談ルームへ入室する →'}
        </button>
      </div>

      {/* 稼働中のルーム一覧 */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <h3 className="text-base font-extrabold text-slate-900">
          現在入室可能なルーム一覧
        </h3>
        <div className="grid md:grid-cols-2 gap-4">
          {sampleRooms.map((room) => {
            const visibleMembers = room.members.filter(
              (m) => !blockedUserIds.includes(m.userId)
            );
            return (
              <div
                key={room.id}
                className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        room.mode === 'STUDY'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {room.mode === 'STUDY' ? '集中自習' : '雑談ルーム'}
                    </span>
                    <span className="text-xs font-bold text-slate-500">
                      定員 {visibleMembers.length} / 3名
                    </span>
                  </div>
                  <div className="font-extrabold text-slate-900 text-sm mb-2">
                    {room.title}
                  </div>
                  <div className="space-y-1.5">
                    {visibleMembers.map((m) => (
                      <div
                        key={m.userId}
                        className="text-xs bg-white border border-slate-200 rounded-lg p-2 text-slate-700"
                      >
                        <div className="font-bold text-slate-900">{m.displayName}</div>
                        {m.goalText && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            目標: {m.goalText}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onJoinRoom({
                      ...room,
                      members: [
                        ...visibleMembers,
                        {
                          userId,
                          displayName: userName,
                          studySubject: userSubject,
                        },
                      ],
                    })
                  }
                  className="w-full py-2.5 rounded-xl bg-white hover:bg-blue-50 border border-blue-600 text-blue-600 font-bold text-xs transition"
                >
                  このルームに参加する
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
