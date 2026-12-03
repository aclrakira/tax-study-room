'use client';

import React, { useState } from 'react';

export type RoomMode = 'RANDOM' | 'ORIGINAL' | 'CHAT';

export interface ActiveRoom {
  id: string;
  mode: RoomMode;
  subject: string;
  chatTheme?: string;
  hostName: string;
  hostUserId: string;
  currentMembers: number;
  maxCapacity: number;
  memberTitles: string[];
}

interface Props {
  userSubject: string;
  blockedUserIds: string[];
  onJoinRoom: (room: { mode: RoomMode; subject: string; chatTheme?: string; roomId?: string }) => void;
}

const TAX_SUBJECTS = [
  '簿記論',
  '財務諸表論',
  '簿財同時学習',
  '法人税法',
  '所得税法',
  '相続税法',
  '消費税法',
  '固定資産税',
  '国税徴収法',
  '住民税',
  '事業税',
  '酒税法',
];

export default function StudyLobby({ userSubject, blockedUserIds, onJoinRoom }: Props) {
  const [createTab, setCreateTab] = useState<RoomMode>('ORIGINAL');
  const [recruitSubject, setRecruitSubject] = useState(userSubject || '簿記論');
  const [chatTheme, setChatTheme] = useState('');

  const [rooms] = useState<ActiveRoom[]>([
    {
      id: 'room-101',
      mode: 'RANDOM',
      subject: '簿記論',
      hostName: 'たなか（簿財）',
      hostUserId: 'u2',
      currentMembers: 2,
      maxCapacity: 3,
      memberTitles: ['理論暗記マスター', '朝活の鉄人'],
    },
    {
      id: 'room-102',
      mode: 'ORIGINAL',
      subject: '法人税法',
      hostName: 'さとう（法人）',
      hostUserId: 'u3',
      currentMembers: 1,
      maxCapacity: 3,
      memberTitles: ['週末追い込み勢'],
    },
    {
      id: 'room-103',
      mode: 'CHAT',
      subject: '全科目共通',
      chatTheme: '直前期の模試結果とメンタル維持法について語ろう',
      hostName: 'けんじ（官報リーチ）',
      hostUserId: 'u4',
      currentMembers: 2,
      maxCapacity: 3,
      memberTitles: ['継続30日達成'],
    },
  ]);

  const visibleRooms = rooms.filter((r) => !blockedUserIds.includes(r.hostUserId));

  const handleRandomMatch = () => {
    const sameSubjectRoom = visibleRooms.find(
      (r) => r.mode !== 'CHAT' && r.subject === userSubject && r.currentMembers < 3
    );
    if (sameSubjectRoom) {
      onJoinRoom({
        mode: 'RANDOM',
        subject: sameSubjectRoom.subject,
        roomId: sameSubjectRoom.id,
      });
      return;
    }
    const anyOpenRoom = visibleRooms.find((r) => r.mode !== 'CHAT' && r.currentMembers < 3);
    if (anyOpenRoom) {
      onJoinRoom({
        mode: 'RANDOM',
        subject: anyOpenRoom.subject,
        roomId: anyOpenRoom.id,
      });
      return;
    }
    onJoinRoom({ mode: 'RANDOM', subject: userSubject });
  };

  const handleCreateCustomRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (createTab === 'CHAT' && !chatTheme.trim()) {
      alert('雑談部屋の会話テーマを入力してください。');
      return;
    }
    onJoinRoom({
      mode: createTab,
      subject: createTab === 'CHAT' ? '全科目共通' : recruitSubject,
      chatTheme: createTab === 'CHAT' ? chatTheme : undefined,
    });
  };

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-8 text-white">
      <div className="bg-gradient-to-r from-blue-900 to-slate-800 border border-blue-500/40 rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold px-2.5 py-1 bg-blue-600 rounded-full">
            3人一組・自動マッチング
          </span>
          <h2 className="text-xl font-bold mt-2">今すぐランダムマッチングで自習を始める</h2>
          <p className="text-sm text-slate-300 mt-1">
            あなたの受験科目（<strong className="text-blue-300">{userSubject}</strong>）と同じ仲間がいる3人部屋を最優先でマッチングします。
          </p>
        </div>
        <button
          onClick={handleRandomMatch}
          className="w-full md:w-auto px-6 py-3.5 bg-blue-500 hover:bg-blue-400 font-bold rounded-xl shadow-lg whitespace-nowrap transition"
        >
          ⚡ 同科目優先で今すぐ入室
        </button>
      </div>

      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4">
        <h3 className="text-lg font-bold">新しい3人部屋を作成する</h3>
        <div className="flex gap-2 border-b border-slate-700 pb-3">
          <button
            type="button"
            onClick={() => setCreateTab('ORIGINAL')}
            className={`px-4 py-2 rounded-lg text-sm font-bold ${
              createTab === 'ORIGINAL' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'
            }`}
          >
            📚 オリジナルルーム（科目で募集）
          </button>
          <button
            type="button"
            onClick={() => setCreateTab('CHAT')}
            className={`px-4 py-2 rounded-lg text-sm font-bold ${
              createTab === 'CHAT' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400'
            }`}
          >
            ☕ 雑談部屋（テーマを設定して会話）
          </button>
        </div>

        <form onSubmit={handleCreateCustomRoom} className="flex flex-col md:flex-row gap-3">
          {createTab === 'ORIGINAL' ? (
            <select
              value={recruitSubject}
              onChange={(e) => setRecruitSubject(e.target.value)}
              className="flex-1 px-4 py-2.5 bg-slate-800 border border-slate-600 rounded-xl text-sm"
            >
              {TAX_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  募集科目：{subj}（定員3名）
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={chatTheme}
              onChange={(e) => setChatTheme(e.target.value)}
              placeholder="会話テーマを入力（例：理論暗記の回転方法・息抜き雑談）"
              className="flex-1 px-4 py-2.5 bg-slate-800 border border-slate-600 rounded-xl text-sm"
            />
          )}
          <button
            type="submit"
            className="px-6 py-2.5 bg-amber-600 hover:bg-amber-500 font-bold rounded-xl text-sm whitespace-nowrap"
          >
            この条件で3人部屋を作成して入室
          </button>
        </form>
      </div>

      <div className="space-y-3">
        <h3 className="text-lg font-bold">現在入室できる3人一組ルーム（{visibleRooms.length}件）</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {visibleRooms.map((room) => (
            <div
              key={room.id}
              className="bg-slate-900 border border-slate-700 rounded-xl p-4 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                      room.mode === 'CHAT'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : room.mode === 'ORIGINAL'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-blue-500/20 text-blue-300'
                    }`}
                  >
                    {room.mode === 'RANDOM' && 'ランダム（同科目優先）'}
                    {room.mode === 'ORIGINAL' && 'オリジナル（科目募集）'}
                    {room.mode === 'CHAT' && '雑談部屋'}
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-400">
                    あと {room.maxCapacity - room.currentMembers} 席（{room.currentMembers}/3人）
                  </span>
                </div>

                <div className="font-bold text-base">
                  {room.mode === 'CHAT' ? `テーマ：${room.chatTheme}` : `科目：${room.subject}`}
                </div>
                <div className="text-xs text-slate-400">部屋主：{room.hostName}</div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {room.memberTitles.map((t, i) => (
                    <span key={i} className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-amber-300">
                      🏅 {t}
                    </span>
                  ))}
                </div>
              </div>

              <button
                onClick={() =>
                  onJoinRoom({
                    mode: room.mode,
                    subject: room.subject,
                    chatTheme: room.chatTheme,
                    roomId: room.id,
                  })
                }
                className="w-full py-2 bg-slate-800 hover:bg-blue-600 border border-slate-600 hover:border-blue-500 rounded-lg text-sm font-bold transition"
              >
                この部屋に入室する
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
