'use client';

import React, { useState } from 'react';
import SubscriptionGate from '@/components/SubscriptionGate';
import StudyLobby, { RoomMode } from '@/components/StudyLobby';
import StudyRoomSession from '@/components/StudyRoomSession';
import DashboardAndSns from '@/components/DashboardAndSns';

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<'LOBBY' | 'ROOM' | 'DASHBOARD'>('LOBBY');

  const [userProfile, setUserProfile] = useState({
    userId: 'user-001',
    email: 'test@example.com',
    displayName: 'あなた（受験生）',
    studySubject: '簿記論',
    totalMinutes: 18720,
    planStatus: 'TRIAL' as 'NONE' | 'TRIAL' | 'ACTIVE' | 'EXPIRED',
    trialEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    stripeCustomerId: null as string | null,
  });

  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);

  const [currentRoom, setCurrentRoom] = useState<{
    mode: RoomMode;
    subject: string;
    chatTheme?: string;
  } | null>(null);

  const handleJoinRoom = (room: { mode: RoomMode; subject: string; chatTheme?: string }) => {
    setCurrentRoom(room);
    setActiveTab('ROOM');
  };

  const handleCompleteAndRecord = (studiedMinutes: number) => {
    setUserProfile((prev) => ({
      ...prev,
      totalMinutes: prev.totalMinutes + studiedMinutes,
    }));
    alert(`お疲れさまでした！今回の自習時間（${studiedMinutes}分）を自動記録しました。`);
    setCurrentRoom(null);
    setActiveTab('DASHBOARD');
  };

  const handleAddManualMinutes = (_subject: string, minutes: number) => {
    setUserProfile((prev) => ({
      ...prev,
      totalMinutes: prev.totalMinutes + minutes,
    }));
  };

  const handleBlockUser = (targetUserId: string, isReport = false) => {
    if (!blockedUserIds.includes(targetUserId)) {
      setBlockedUserIds((prev) => [...prev, targetUserId]);
    }
    alert(
      isReport
        ? '運営へ通報し、このユーザーをブロックしました（今後ルームでマッチせず、SNSでも非表示になります）。'
        : 'このユーザーをブロックしました（今後ルームでマッチせず、SNSでも非表示になります）。'
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800 bg-slate-900/90 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="font-extrabold text-base tracking-tight">
            📚 3人1組オンライン自習室 <span className="text-xs font-normal text-blue-400">税理士試験</span>
          </div>
          <nav className="flex gap-2 text-xs font-bold">
            <button
              onClick={() => setActiveTab('LOBBY')}
              className={`px-3.5 py-2 rounded-lg transition ${
                activeTab === 'LOBBY' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              🚪 自習室ロビー（3人マッチング）
            </button>
            {currentRoom && (
              <button
                onClick={() => setActiveTab('ROOM')}
                className={`px-3.5 py-2 rounded-lg transition ${
                  activeTab === 'ROOM' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-emerald-300'
                }`}
              >
                🎥 入室中の部屋へ戻る
              </button>
            )}
            <button
              onClick={() => setActiveTab('DASHBOARD')}
              className={`px-3.5 py-2 rounded-lg transition ${
                activeTab === 'DASHBOARD' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              📊 学習時間比較 ＆ SNS
            </button>
          </nav>
        </div>
      </header>

      <main className="py-6 px-4">
        <SubscriptionGate
          userId={userProfile.userId}
          email={userProfile.email}
          planStatus={userProfile.planStatus}
          trialEndsAt={userProfile.trialEndsAt}
          stripeCustomerId={userProfile.stripeCustomerId}
        >
          {activeTab === 'LOBBY' && (
            <StudyLobby
              userSubject={userProfile.studySubject}
              blockedUserIds={blockedUserIds}
              onJoinRoom={handleJoinRoom}
            />
          )}

          {activeTab === 'ROOM' && currentRoom && (
            <StudyRoomSession
              roomMode={currentRoom.mode}
              chatTheme={currentRoom.chatTheme}
              onCompleteAndRecord={handleCompleteAndRecord}
              onBlockUser={handleBlockUser}
            />
          )}

          {activeTab === 'DASHBOARD' && (
            <DashboardAndSns
              userId={userProfile.userId}
              userName={userProfile.displayName}
              userSubject={userProfile.studySubject}
              currentTotalMinutes={userProfile.totalMinutes}
              blockedUserIds={blockedUserIds}
              onAddManualMinutes={handleAddManualMinutes}
              onBlockUser={(id) => handleBlockUser(id, false)}
            />
          )}
        </SubscriptionGate>
      </main>
    </div>
  );
}
