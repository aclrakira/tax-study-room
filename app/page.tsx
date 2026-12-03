'use client';

import React, { useEffect, useState } from 'react';
import { getCurrentUser, signOut, fetchUserAttributes } from 'aws-amplify/auth';
import { ensureAmplifyConfigured, getDbClient } from '@/lib/amplifyClient';
import AuthGate from '@/components/AuthGate';
import SubscriptionGate from '@/components/SubscriptionGate';
import StudyLobby, { ActiveRoom } from '@/components/StudyLobby';
import StudyRoomSession from '@/components/StudyRoomSession';
import DashboardAndSns from '@/components/DashboardAndSns';

export default function HomePage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authUser, setAuthUser] = useState<{ userId: string; email: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'LOBBY' | 'ROOM' | 'DASHBOARD'>('LOBBY');

  const [userProfile, setUserProfile] = useState({
    userId: '',
    email: '',
    displayName: '受験生',
    studySubject: '簿記論',
    targetPassYear: 2027,
    totalMinutes: 0,
    streakDays: 1,
    titleBadge: '駆け出し受験生',
    planStatus: 'NONE' as 'NONE' | 'TRIAL' | 'ACTIVE' | 'EXPIRED',
    trialEndsAt: null as string | null,
    stripeCustomerId: null as string | null,
  });

  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const [currentRoom, setCurrentRoom] = useState<ActiveRoom | null>(null);

  const loadProfileAndBlocks = async (userId: string, email: string) => {
    try {
      const db = getDbClient();
      const { data: existing } = await (db.models.UserProfile as any).get({ id: userId });

      if (existing) {
        setUserProfile({
          userId: existing.userId || userId,
          email: existing.email || email,
          displayName: existing.displayName || '受験生',
          studySubject: existing.studySubject || '簿記論',
          targetPassYear: existing.targetPassYear || 2027,
          totalMinutes: existing.fiscalYearMinutes || 0,
          streakDays: existing.streakDays || 1,
          titleBadge: existing.titleBadge || '駆け出し受験生',
          planStatus: (existing.planStatus || 'NONE') as any,
          trialEndsAt: existing.trialEndsAt || null,
          stripeCustomerId: existing.stripeCustomerId || null,
        });
      } else {
        const { data: created } = await (db.models.UserProfile as any).create({
          id: userId,
          userId,
          email,
          displayName: email.split('@')[0],
          studySubject: '簿記論',
          targetPassYear: 2027,
          fiscalYearMinutes: 0,
          streakDays: 1,
          titleBadge: '駆け出し受験生',
          planStatus: 'NONE',
        });
        setUserProfile({
          userId,
          email,
          displayName: created.displayName,
          studySubject: '簿記論',
          targetPassYear: 2027,
          totalMinutes: 0,
          streakDays: 1,
          titleBadge: '駆け出し受験生',
          planStatus: 'NONE',
          trialEndsAt: null,
          stripeCustomerId: null,
        });
      }

      const { data: blocks } = await (db.models.UserBlock as any).list({
        filter: { blockerId: { eq: userId } },
      });
      setBlockedUserIds((blocks || []).map((b: any) => b.blockedUserId));
    } catch {
      setUserProfile((prev) => ({ ...prev, userId, email }));
    }
  };

  useEffect(() => {
    (async () => {
      try {
        ensureAmplifyConfigured();
        const current = await getCurrentUser();
        const attrs = await fetchUserAttributes();
        const email = attrs.email || '';
        setAuthUser({ userId: current.userId, email });
        await loadProfileAndBlocks(current.userId, email);
      } catch {
        setAuthUser(null);
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);

  const handleAuthenticated = async (user: { userId: string; email: string }) => {
    setAuthUser(user);
    await loadProfileAndBlocks(user.userId, user.email);
  };

  const handleLogout = async () => {
    try {
      await signOut();
    } catch {}
    setAuthUser(null);
    setCurrentRoom(null);
  };

  const saveMinutesToDb = async (addedMinutes: number, source: 'ROOM_AUTO' | 'MANUAL') => {
    const nextTotal = userProfile.totalMinutes + addedMinutes;
    const nextTitle =
      nextTotal >= 18000
        ? '官報合格レベル継続者'
        : nextTotal >= 6000
        ? '100時間突破の鉄人'
        : nextTotal >= 600
        ? '10時間達成ルーキー'
        : '駆け出し受験生';

    setUserProfile((prev) => ({
      ...prev,
      totalMinutes: nextTotal,
      titleBadge: nextTitle,
    }));

    try {
      const db = getDbClient();
      await (db.models.UserProfile as any).update({
        id: userProfile.userId,
        fiscalYearMinutes: nextTotal,
        titleBadge: nextTitle,
        lastStudyDate: new Date().toISOString().slice(0, 10),
      });
      await (db.models.StudyLog as any).create({
        userId: userProfile.userId,
        subject: userProfile.studySubject,
        minutes: addedMinutes,
        source,
        recordedDate: new Date().toISOString().slice(0, 10),
      });
    } catch {}
  };

  const handleCompleteAndRecord = async (studiedMinutes: number) => {
    await saveMinutesToDb(studiedMinutes, 'ROOM_AUTO');
    alert(`お疲れさまでした！今回の自習時間（${studiedMinutes}分）を自動記録しました。`);
    setCurrentRoom(null);
    setActiveTab('DASHBOARD');
  };

  const handleAddManualMinutes = async (_subject: string, minutes: number) => {
    await saveMinutesToDb(minutes, 'MANUAL');
  };

  const handleBlockUser = async (targetUserId: string, isReport = false) => {
    if (!blockedUserIds.includes(targetUserId)) {
      setBlockedUserIds((prev) => [...prev, targetUserId]);
      try {
        const db = getDbClient();
        await (db.models.UserBlock as any).create({
          blockerId: userProfile.userId,
          blockedUserId: targetUserId,
          reason: isReport ? 'REPORT_AND_BLOCK' : 'BLOCK',
        });
      } catch {}
    }
    alert(
      isReport
        ? '運営へ通報し、このユーザーをブロックしました（今後ルームでマッチせず、SNSでも非表示になります）。'
        : 'このユーザーをブロックしました（今後ルームでマッチせず、SNSでも非表示になります）。'
    );
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center text-sm">
        読み込み中...
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen bg-slate-950 text-white px-4 py-8">
        <AuthGate onAuthenticated={handleAuthenticated} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800 bg-slate-900/90 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="font-extrabold text-base tracking-tight">
            📚 3人1組オンライン自習室 <span className="text-xs font-normal text-blue-400">税理士試験</span>
          </div>
          <nav className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <button
              onClick={() => setActiveTab('LOBBY')}
              className={`px-3.5 py-2 rounded-lg transition ${
                activeTab === 'LOBBY' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              🚪 自習室ロビー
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
            <button
              onClick={handleLogout}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white"
            >
              ログアウト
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
              userId={userProfile.userId}
              userName={userProfile.displayName}
              userSubject={userProfile.studySubject}
              blockedUserIds={blockedUserIds}
              onJoinRoom={(room) => {
                setCurrentRoom(room);
                setActiveTab('ROOM');
              }}
            />
          )}

          {activeTab === 'ROOM' && currentRoom && (
            <StudyRoomSession
              room={currentRoom}
              currentUser={{
                userId: userProfile.userId,
                displayName: userProfile.displayName,
                studySubject: userProfile.studySubject,
                targetPassYear: userProfile.targetPassYear,
                fiscalYearMinutes: userProfile.totalMinutes,
                streakDays: userProfile.streakDays,
                titleBadge: userProfile.titleBadge,
              }}
              blockedUserIds={blockedUserIds}
              onCompleteAndRecord={handleCompleteAndRecord}
              onBlockUser={handleBlockUser}
            />
          )}

          {activeTab === 'DASHBOARD' && (
            <DashboardAndSns
              userId={userProfile.userId}
              userName={userProfile.displayName}
              userTitle={userProfile.titleBadge}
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
