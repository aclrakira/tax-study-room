'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import LandingPage from '@/components/LandingPage';
import AuthGate from '@/components/AuthGate';
import SubscriptionGate from '@/components/SubscriptionGate';
import StudyLobby, { ActiveRoom } from '@/components/StudyLobby';
import StudyRoomSession from '@/components/StudyRoomSession';
import DashboardAndSns from '@/components/DashboardAndSns';

export default function HomePage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authUser, setAuthUser] = useState<{ userId: string; email: string } | null>(null);

  const [viewMode, setViewMode] = useState<'LP' | 'AUTH' | 'APP'>('LP');
  const [authInitialMode, setAuthInitialMode] = useState<'LOGIN' | 'SIGNUP'>('LOGIN');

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
      const { data: existing } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (existing) {
        setUserProfile({
          userId: existing.user_id || userId,
          email: existing.email || email,
          displayName: existing.display_name || '受験生',
          studySubject: existing.study_subject || '簿記論',
          targetPassYear: existing.target_pass_year || 2027,
          totalMinutes: existing.fiscal_year_minutes || 0,
          streakDays: existing.streak_days || 1,
          titleBadge: existing.title_badge || '駆け出し受験生',
          planStatus: (existing.plan_status || 'NONE') as any,
          trialEndsAt: existing.trial_ends_at || null,
          stripeCustomerId: existing.stripe_customer_id || null,
        });
      } else {
        const defaultName = email.split('@')[0] || '受験生';
        const { data: created } = await supabase
          .from('user_profiles')
          .insert({
            id: userId,
            user_id: userId,
            email,
            display_name: defaultName,
            study_subject: '簿記論',
            target_pass_year: 2027,
            fiscal_year_minutes: 0,
            streak_days: 1,
            title_badge: '駆け出し受験生',
            plan_status: 'NONE',
          })
          .select()
          .single();

        setUserProfile({
          userId,
          email,
          displayName: created?.display_name || defaultName,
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

      const { data: blocks } = await supabase
        .from('user_blocks')
        .select('blocked_user_id')
        .eq('blocker_id', userId);

      setBlockedUserIds((blocks || []).map((b: any) => b.blocked_user_id));
    } catch {
      setUserProfile((prev) => ({ ...prev, userId, email }));
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user) {
          const email = session.user.email || '';
          setAuthUser({ userId: session.user.id, email });
          await loadProfileAndBlocks(session.user.id, email);
        } else {
          setAuthUser(null);
        }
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
    setViewMode('APP');
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {}
    setAuthUser(null);
    setCurrentRoom(null);
    setViewMode('LP');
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
      const today = new Date().toISOString().slice(0, 10);
      await supabase
        .from('user_profiles')
        .update({
          fiscal_year_minutes: nextTotal,
          title_badge: nextTitle,
          last_study_date: today,
        })
        .eq('id', userProfile.userId);

      await supabase.from('study_logs').insert({
        user_id: userProfile.userId,
        subject: userProfile.studySubject,
        minutes: addedMinutes,
        source,
        recorded_date: today,
      });
    } catch {}
  };

  const handleCompleteAndRecord = async (studiedMinutes: number, isChatRoom = false) => {
    if (!isChatRoom) {
      await saveMinutesToDb(studiedMinutes, 'ROOM_AUTO');
      alert(`お疲れさまでした！今回の自習時間（${studiedMinutes}分）を自動記録しました。`);
    }
    setCurrentRoom(null);
    setActiveTab(isChatRoom ? 'LOBBY' : 'DASHBOARD');
  };

  const handleCancelEntry = () => {
    setCurrentRoom(null);
    setActiveTab('LOBBY');
  };

  const handleAddManualMinutes = async (_subject: string, minutes: number) => {
    await saveMinutesToDb(minutes, 'MANUAL');
  };

  const handleBlockUser = async (targetUserId: string, isReport = false) => {
    if (!blockedUserIds.includes(targetUserId)) {
      setBlockedUserIds((prev) => [...prev, targetUserId]);
      try {
        await supabase.from('user_blocks').insert({
          blocker_id: userProfile.userId,
          blocked_user_id: targetUserId,
          reason: isReport ? 'REPORT_AND_BLOCK' : 'BLOCK',
        });
      } catch {}
    }
    alert(
      isReport
        ? '運営へ通報し、このユーザーをブロックしました（今後ルームでマッチせず、掲示板でも非表示になります）。'
        : 'このユーザーをブロックしました（今後ルームでマッチせず、掲示板でも非表示になります）。'
    );
  };

  const isMemberUnlocked =
    userProfile.planStatus === 'TRIAL' || userProfile.planStatus === 'ACTIVE';

  if (viewMode === 'LP') {
    return (
      <LandingPage
        isLoggedIn={authChecked && Boolean(authUser)}
        onOpenAuth={(mode) => {
          setAuthInitialMode(mode);
          setViewMode('AUTH');
        }}
        onEnterApp={() => setViewMode('APP')}
      />
    );
  }

  if (viewMode === 'AUTH' || !authUser) {
    if (!authChecked) {
      return (
        <div className="min-h-screen bg-slate-100 text-slate-700 flex items-center justify-center text-sm">
          読み込み中...
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 px-4 py-8">
        <AuthGate
          initialMode={authInitialMode}
          onBackToLp={() => setViewMode('LP')}
          onAuthenticated={handleAuthenticated}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b-2 border-slate-200 bg-white sticky top-0 z-10 shadow-xs">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setViewMode('LP')}
            className="font-extrabold text-base tracking-tight text-slate-900 text-left hover:opacity-80 flex items-center gap-2"
            title="トップページ（LP）へ戻る"
          >
            <span>📚 3人1組オンライン自習室</span>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-600 text-white">
              税理士試験
            </span>
          </button>
          <nav className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <button
              onClick={() => setActiveTab('LOBBY')}
              className={`px-3.5 py-2 rounded-lg transition ${
                activeTab === 'LOBBY'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200'
              }`}
            >
              🚪 自習室ロビー {!isMemberUnlocked && '🔒'}
            </button>
            {currentRoom && (
              <button
                onClick={() => setActiveTab('ROOM')}
                className={`px-3.5 py-2 rounded-lg transition ${
                  activeTab === 'ROOM'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                }`}
              >
                🎥 入室中の部屋へ戻る
              </button>
            )}
            <button
              onClick={() => setActiveTab('DASHBOARD')}
              className={`px-3.5 py-2 rounded-lg transition ${
                activeTab === 'DASHBOARD'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200'
              }`}
            >
              📊 学習時間比較 ＆ 掲示板 {!isMemberUnlocked && '🔒'}
            </button>
            <button
              onClick={handleLogout}
              className="px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-600"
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
              onCompleteAndRecord={(mins) =>
                handleCompleteAndRecord(mins, currentRoom.mode === 'CHAT')
              }
              onCancelEntry={handleCancelEntry}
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
