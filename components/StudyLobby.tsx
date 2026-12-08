'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import HelpButton from './HelpButton';

export type RoomMode = 'RANDOM' | 'ORIGINAL' | 'CHAT';

export interface ActiveRoom {
  id: string;
  mode: RoomMode;
  subject: string;
  chatTheme?: string | null;
  hostName: string;
  hostUserId: string;
  currentMembers: number;
  maxCapacity: number;
  zoomUrl?: string | null;
}

interface Props {
  userId: string;
  userName: string;
  userSubject: string;
  blockedUserIds: string[];
  onJoinRoom: (room: ActiveRoom) => void;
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

export default function StudyLobby({
  userId,
  userName,
  userSubject,
  blockedUserIds,
  onJoinRoom,
}: Props) {
  const [createTab, setCreateTab] = useState<RoomMode>('ORIGINAL');
  const [recruitSubject, setRecruitSubject] = useState(userSubject || '簿記論');
  const [chatTheme, setChatTheme] = useState('');
  const [rooms, setRooms] = useState<ActiveRoom[]>([]);
  const [loading, setLoading] = useState(true);

  const defaultZoomUrl = process.env.NEXT_PUBLIC_ZOOM_DEFAULT_URL || '';

  const fetchOpenRooms = async () => {
    try {
      const { data } = await supabase
        .from('study_rooms')
        .select('*')
        .eq('status', 'WAITING')
        .order('created_at', { ascending: false });

      const mapped: ActiveRoom[] = (data || [])
        .filter((r: any) => (r.current_count || 1) < (r.max_capacity || 3))
        .map((r: any) => ({
          id: r.id,
          mode: (r.room_type || 'RANDOM') as RoomMode,
          subject: r.subject || '簿記論',
          chatTheme: r.chat_theme,
          hostName: r.host_name || '受験生',
          hostUserId: r.host_user_id,
          currentMembers: r.current_count || 1,
          maxCapacity: r.max_capacity || 3,
          zoomUrl: r.zoom_url || defaultZoomUrl,
        }));
      setRooms(mapped);
    } catch {
      setRooms([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOpenRooms();
  }, []);

  const visibleRooms = rooms.filter((r) => !blockedUserIds.includes(r.hostUserId));

  const createAndEnterRoom = async (mode: RoomMode, subject: string, theme?: string) => {
    try {
      const { data: created, error } = await supabase
        .from('study_rooms')
        .insert({
          room_type: mode,
          subject,
          chat_theme: theme || null,
          host_user_id: userId,
          host_name: userName,
          status: 'WAITING',
          max_capacity: 3,
          current_count: 1,
          zoom_url: defaultZoomUrl,
        })
        .select()
        .single();

      if (error) throw error;

      onJoinRoom({
        id: created.id,
        mode,
        subject,
        chatTheme: theme,
        hostName: userName,
        hostUserId: userId,
        currentMembers: 1,
        maxCapacity: 3,
        zoomUrl: defaultZoomUrl,
      });
    } catch (err: any) {
      alert('ルーム作成に失敗しました：' + err.message);
    }
  };

  const enterExistingRoom = async (room: ActiveRoom) => {
    try {
      const nextCount = room.currentMembers + 1;
      await supabase
        .from('study_rooms')
        .update({
          current_count: nextCount,
          status: nextCount >= 3 ? 'ACTIVE' : 'WAITING',
        })
        .eq('id', room.id);

      onJoinRoom({ ...room, currentMembers: nextCount });
    } catch {
      onJoinRoom(room);
    }
  };

  const handleRandomMatch = async () => {
    const sameSubjectRoom = visibleRooms.find(
      (r) => r.mode !== 'CHAT' && r.subject === userSubject && r.currentMembers < 3
    );
    if (sameSubjectRoom) {
      await enterExistingRoom(sameSubjectRoom);
      return;
    }
    const anyOpenRoom = visibleRooms.find((r) => r.mode !== 'CHAT' && r.currentMembers < 3);
    if (anyOpenRoom) {
      await enterExistingRoom(anyOpenRoom);
      return;
    }
    await createAndEnterRoom('RANDOM', userSubject);
  };

  const handleCreateCustomRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createTab === 'CHAT' && !chatTheme.trim()) {
      alert('雑談部屋の会話テーマを入力してください。');
      return;
    }
    await createAndEnterRoom(
      createTab,
      createTab === 'CHAT' ? '全科目共通' : recruitSubject,
      createTab === 'CHAT' ? chatTheme.trim() : undefined
    );
  };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-8 text-white">
      <div className="relative bg-gradient-to-r from-blue-900 to-slate-800 border border-blue-500/40 rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="absolute top-4 right-4">
          <HelpButton
            title="ランダムマッチング"
            description="ボタンを押すだけで、同じ受験科目を勉強している仲間がいる3人部屋へ自動入室します。空き部屋がない場合はあなたが1人目として新しい部屋を自動作成します。"
          />
        </div>
        <div className="pr-8">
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
          className="w-full md:w-auto px-6 py-3.5 bg-blue-500 hover:bg-blue-400 font-bold rounded-xl shadow-lg whitespace-nowrap transition mt-2 md:mt-0"
        >
          ⚡ 同科目優先で今すぐ入室
        </button>
      </div>

      <div className="relative bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold">新しい3人部屋を作成する</h3>
          <HelpButton
            title="新しい3人部屋の作成"
            description={
              '【オリジナルルーム】科目を指定して最大3人の自習仲間を募集します。入室前に「今回の目標宣言」が必要です。\n【雑談部屋】勉強の合間の息抜きや情報交換用の部屋です。目標宣言や振り返りなしで気軽に入退室できます。'
            }
          />
        </div>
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

      <div className="relative bg-slate-900/40 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold">現在入室できる3人一組ルーム（{visibleRooms.length}件）</h3>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchOpenRooms}
              className="text-xs px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300"
            >
              🔄 最新の空き状況に更新
            </button>
            <HelpButton
              title="募集中ルーム一覧"
              description="現在他の受験生が待機している部屋の一覧です。空き席がある部屋を選んで「この部屋に入室する」を押すと合流できます。"
            />
          </div>
        </div>

        {loading ? (
          <div className="text-sm text-slate-400 py-6 text-center">募集中のルームを読み込み中...</div>
        ) : visibleRooms.length === 0 ? (
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-6 text-center text-sm text-slate-400">
            現在待機中の空き部屋はありません。上の「⚡ 同科目優先で今すぐ入室」または「新しい3人部屋を作成する」から最初の1人目として入室できます！
          </div>
        ) : (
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
                </div>

                <button
                  onClick={() => enterExistingRoom(room)}
                  className="w-full py-2 bg-slate-800 hover:bg-blue-600 border border-slate-600 hover:border-blue-500 rounded-lg text-sm font-bold transition"
                >
                  この部屋に入室する
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
