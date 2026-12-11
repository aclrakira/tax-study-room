'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

interface ReplyItem {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

interface PostItem {
  id: string;
  userId: string;
  userName: string;
  userTitle: string;
  postType: 'X_SHORT' | 'BLOG';
  title?: string;
  subject: string;
  categoryTag: string;
  content: string;
  imageUrl?: string;
  imagePath?: string;
  likesCount: number;
  likedBy: string[];
  replies: ReplyItem[];
  reportCount: number;
  reportedBy: string[];
  createdAt: string;
}

interface LeaderboardRow {
  userId: string;
  name: string;
  title: string;
  hours: number;
  isMe: boolean;
}

interface Props {
  userId: string;
  userName: string;
  userTitle: string;
  userSubjects: string[];
  activeSubject: string;
  onSelectActiveSubject: (subject: string) => void;
  currentTotalMinutes: number;
  blockedUserIds: string[];
  onAddManualMinutes: (subject: string, minutes: number) => Promise<void>;
  onBlockUser: (targetUserId: string) => void;
}

// 税理士試験 全11科目（重複していた「簿財同時学習」を整理）
const TARGET_HOURS_BY_SUBJECT: Record<string, number> = {
  簿記論: 700,
  財務諸表論: 750,
  法人税法: 1250,
  所得税法: 1100,
  相続税法: 1000,
  消費税法: 650,
  固定資産税: 450,
  国税徴収法: 450,
  住民税: 375,
  事業税: 375,
  酒税法: 325,
};

// 整理済みカテゴリタグ（有用なタグを追加し重複を整理）
const CATEGORY_TAGS = [
  '理論',
  '計算',
  '勉強法',
  '模試・答練',
  'モチベ・息抜き',
  '質問・相談',
] as const;

const IMAGE_ALLOWED_CATEGORIES = ['模試・答練', '勉強法'];
const RETENTION_DAYS = 180;

// 画像をブラウザ側で自動リサイズ＆圧縮（約100KB前後に軽量化）
async function compressImageFile(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1000;
      let width = img.width;
      let height = img.height;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('画像処理に失敗しました'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('画像の圧縮に失敗しました'));
        },
        'image/jpeg',
        0.75
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('画像の読み込みに失敗しました'));
    };
    img.src = objectUrl;
  });
}

export default function DashboardAndSns({
  userId,
  userName,
  userTitle,
  userSubjects,
  activeSubject,
  onSelectActiveSubject,
  currentTotalMinutes,
  blockedUserIds,
  onAddManualMinutes,
  onBlockUser,
}: Props) {
  const [manualHours, setManualHours] = useState('1');
  const [manualMins, setManualMins] = useState('0');

  // 解説ポップアップ状態（ホバー表示）
  const [showStatsHelp, setShowStatsHelp] = useState(false);
  const [showLbHelp, setShowLbHelp] = useState(false);
  const [showBoardHelp, setShowBoardHelp] = useState(false);

  // リーダーボード状態
  const [lbPeriod, setLbPeriod] = useState<'WEEKLY' | 'YEARLY'>('YEARLY');
  const [lbSubject, setLbSubject] = useState<string>(activeSubject);
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [loadingLb, setLoadingLb] = useState(true);

  // 掲示板・ブログ投稿フォーム状態
  const [postType, setPostType] = useState<'X_SHORT' | 'BLOG'>('X_SHORT');
  const [blogTitle, setBlogTitle] = useState('');
  const [postText, setPostText] = useState('');
  const [selectedSubjectTag, setSelectedSubjectTag] = useState<string>(activeSubject);
  const [selectedCategoryTag, setSelectedCategoryTag] = useState<string>('理論');
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const [submittingPost, setSubmittingPost] = useState(false);

  // 検索・絞り込み状態
  const [filterType, setFilterType] = useState<'ALL' | 'X_SHORT' | 'BLOG'>('ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterSubject, setFilterSubject] = useState<string>('ALL');
  const [searchKeyword, setSearchKeyword] = useState<string>('');

  // タイムライン・返信状態
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [openReplyPostId, setOpenReplyPostId] = useState<string | null>(null);
  const [replyInputs, setReplyInputs] = useState<Record<string, string>>({});

  useEffect(() => {
    setLbSubject(activeSubject);
    setSelectedSubjectTag(activeSubject);
  }, [activeSubject]);

  const canAttachImage =
    postType === 'BLOG' && IMAGE_ALLOWED_CATEGORIES.includes(selectedCategoryTag);

  useEffect(() => {
    if (!canAttachImage) {
      setSelectedImageFile(null);
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
        setImagePreviewUrl('');
      }
    }
  }, [canAttachImage]);

  const fetchLeaderboard = async () => {
    setLoadingLb(true);
    try {
      if (lbPeriod === 'YEARLY') {
        const { data: users } = await supabase
          .from('user_profiles')
          .select('user_id, display_name, title_badge, study_subject, fiscal_year_minutes')
          .ilike('study_subject', `%${lbSubject}%`)
          .order('fiscal_year_minutes', { ascending: false })
          .limit(30);

        const ranked: LeaderboardRow[] = (users || [])
          .filter((u: any) => !blockedUserIds.includes(u.user_id))
          .map((u: any) => {
            const mins =
              u.user_id === userId && userSubjects.includes(lbSubject)
                ? Math.max(u.fiscal_year_minutes || 0, currentTotalMinutes)
                : u.fiscal_year_minutes || 0;
            return {
              userId: u.user_id,
              name: u.display_name || '受験生',
              title: u.title_badge || '駆け出し受験生',
              hours: Math.round((mins / 60) * 10) / 10,
              isMe: u.user_id === userId,
            };
          })
          .sort((a, b) => b.hours - a.hours)
          .slice(0, 15);

        setLeaderboard(ranked);
      } else {
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        const fromDate = sevenDaysAgo.toISOString().slice(0, 10);

        const { data: logs } = await supabase
          .from('study_logs')
          .select('user_id, minutes')
          .eq('subject', lbSubject)
          .gte('recorded_date', fromDate);

        const { data: users } = await supabase
          .from('user_profiles')
          .select('user_id, display_name, title_badge')
          .ilike('study_subject', `%${lbSubject}%`);

        const minutesMap: Record<string, number> = {};
        (logs || []).forEach((log: any) => {
          minutesMap[log.user_id] = (minutesMap[log.user_id] || 0) + (log.minutes || 0);
        });

        const ranked: LeaderboardRow[] = (users || [])
          .filter((u: any) => !blockedUserIds.includes(u.user_id))
          .map((u: any) => ({
            userId: u.user_id,
            name: u.display_name || '受験生',
            title: u.title_badge || '駆け出し受験生',
            hours: Math.round(((minutesMap[u.user_id] || 0) / 60) * 10) / 10,
            isMe: u.user_id === userId,
          }))
          .sort((a, b) => b.hours - a.hours)
          .slice(0, 15);

        setLeaderboard(ranked);
      }
    } catch {
      setLeaderboard([]);
    } finally {
      setLoadingLb(false);
    }
  };

  // 投稿一覧取得 ＋ 180日経過した古い投稿・画像の自動削除
  const fetchPostsAndCleanup = async () => {
    setLoadingPosts(true);
    try {
      const { data } = await supabase
        .from('sns_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      const nowMs = Date.now();
      const retentionMs = RETENTION_DAYS * 24 * 60 * 60 * 1000;
      const expiredRows: any[] = [];
      const activeRows: any[] = [];

      (data || []).forEach((row: any) => {
        const createdMs = row.created_at ? new Date(row.created_at).getTime() : nowMs;
        if (nowMs - createdMs > retentionMs) {
          expiredRows.push(row);
        } else {
          activeRows.push(row);
        }
      });

      if (expiredRows.length > 0) {
        const expiredIds = expiredRows.map((r) => r.id);
        const expiredPaths = expiredRows.map((r) => r.image_path).filter(Boolean);
        try {
          if (expiredPaths.length > 0) {
            await supabase.storage.from('blog-images').remove(expiredPaths);
          }
          await supabase.from('sns_posts').delete().in('id', expiredIds);
        } catch {}
      }

      const formatted: PostItem[] = activeRows.map((row: any) => ({
        id: row.id,
        userId: row.author_id,
        userName: row.author_name || '受験生',
        userTitle: row.author_title || '受験生',
        postType: row.post_type === 'BLOG' ? 'BLOG' : 'X_SHORT',
        title: row.title || undefined,
        subject: row.subject_tag || '簿記論',
        categoryTag: row.category_tag || '理論',
        content: row.content || '',
        imageUrl: row.image_url || undefined,
        imagePath: row.image_path || undefined,
        likesCount: row.likes_count || 0,
        likedBy: Array.isArray(row.liked_by) ? row.liked_by : [],
        replies: Array.isArray(row.replies) ? row.replies : [],
        reportCount: row.report_count || 0,
        reportedBy: Array.isArray(row.reported_by) ? row.reported_by : [],
        createdAt: row.created_at
          ? new Date(row.created_at).toLocaleString('ja-JP', {
              year: 'numeric',
              month: 'numeric',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : '',
      }));

      setPosts(formatted);
    } catch {
      setPosts([]);
    } finally {
      setLoadingPosts(false);
    }
  };

  useEffect(() => {
    fetchLeaderboard();
  }, [lbPeriod, lbSubject, currentTotalMinutes, blockedUserIds]);

  useEffect(() => {
    fetchPostsAndCleanup();
  }, []);

  // 複数科目の場合は選択中科目の合算目安で進捗を比較
  const totalTargetHours =
    userSubjects.reduce((sum, subj) => sum + (TARGET_HOURS_BY_SUBJECT[subj] || 700), 0) || 700;
  const currentHours = Math.round((currentTotalMinutes / 60) * 10) / 10;
  const passerAvgCurrentHours = Math.round(totalTargetHours * 0.42);
  const progressPct = Math.min(100, Math.round((currentHours / totalTargetHours) * 100));

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = (Number(manualHours) || 0) * 60 + (Number(manualMins) || 0);
    if (total <= 0) return;
    await onAddManualMinutes(activeSubject, total);
    alert(`${activeSubject}の学習時間（${total}分）を記録しました！`);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('画像ファイル（JPG / PNG / WebP等）を選択してください。');
      return;
    }
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setSelectedImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postText.trim() || submittingPost) return;
    if (postType === 'BLOG' && !blogTitle.trim()) {
      alert('ブログ記事のタイトルを入力してください。');
      return;
    }

    setSubmittingPost(true);
    const text = postText.trim();
    const title = postType === 'BLOG' ? blogTitle.trim() : null;
    let uploadedUrl: string | undefined;
    let uploadedPath: string | undefined;

    try {
      if (canAttachImage && selectedImageFile) {
        const compressedBlob = await compressImageFile(selectedImageFile);
        const filePath = `${userId}/${Date.now()}.jpg`;
        const { error: uploadErr } = await supabase.storage
          .from('blog-images')
          .upload(filePath, compressedBlob, {
            contentType: 'image/jpeg',
            upsert: false,
          });

        if (uploadErr) {
          throw new Error(
            '画像のアップロードに失敗しました（Supabaseのblog-imagesバケット設定を確認してください）。'
          );
        }

        const { data: publicUrlData } = supabase.storage
          .from('blog-images')
          .getPublicUrl(filePath);
        uploadedUrl = publicUrlData.publicUrl;
        uploadedPath = filePath;
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('sns_posts')
        .insert({
          author_id: userId,
          author_name: userName,
          author_title: userTitle,
          post_type: postType,
          title,
          content: text,
          subject_tag: selectedSubjectTag,
          category_tag: selectedCategoryTag,
          image_url: uploadedUrl || null,
          image_path: uploadedPath || null,
          likes_count: 0,
          liked_by: [],
          replies: [],
          report_count: 0,
          reported_by: [],
        })
        .select()
        .single();

      if (insertErr) throw insertErr;

      const newPost: PostItem = {
        id: inserted.id,
        userId,
        userName,
        userTitle,
        postType,
        title: title || undefined,
        subject: selectedSubjectTag,
        categoryTag: selectedCategoryTag,
        content: text,
        imageUrl: uploadedUrl,
        imagePath: uploadedPath,
        likesCount: 0,
        likedBy: [],
        replies: [],
        reportCount: 0,
        reportedBy: [],
        createdAt: 'たった今',
      };

      setPosts((prev) => [newPost, ...prev]);
      setBlogTitle('');
      setPostText('');
      setSelectedImageFile(null);
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
        setImagePreviewUrl('');
      }
    } catch (err: any) {
      alert(err.message || '投稿の保存に失敗しました。');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleToggleLike = async (post: PostItem) => {
    const alreadyLiked = post.likedBy.includes(userId);
    const nextLikedBy = alreadyLiked
      ? post.likedBy.filter((id) => id !== userId)
      : [...post.likedBy, userId];
    const nextCount = nextLikedBy.length;

    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id ? { ...p, likedBy: nextLikedBy, likesCount: nextCount } : p
      )
    );

    try {
      await supabase
        .from('sns_posts')
        .update({
          liked_by: nextLikedBy,
          likes_count: nextCount,
        })
        .eq('id', post.id);
    } catch {}
  };

  const handleAddReply = async (post: PostItem) => {
    const replyText = (replyInputs[post.id] || '').trim();
    if (!replyText) return;

    const newReply: ReplyItem = {
      id: `reply-${Date.now()}`,
      authorId: userId,
      authorName: userName,
      content: replyText,
      createdAt: new Date().toLocaleString('ja-JP', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    const nextReplies = [...post.replies, newReply];
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, replies: nextReplies } : p))
    );
    setReplyInputs((prev) => ({ ...prev, [post.id]: '' }));

    try {
      await supabase
        .from('sns_posts')
        .update({ replies: nextReplies })
        .eq('id', post.id);
    } catch {}
  };

  const handleDeleteReply = async (post: PostItem, replyId: string) => {
    const nextReplies = post.replies.filter((r) => r.id !== replyId);
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, replies: nextReplies } : p))
    );
    try {
      await supabase
        .from('sns_posts')
        .update({ replies: nextReplies })
        .eq('id', post.id);
    } catch {}
  };

  const handleDeletePost = async (post: PostItem) => {
    if (!window.confirm('この投稿を削除しますか？')) return;
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
    try {
      if (post.imagePath) {
        await supabase.storage.from('blog-images').remove([post.imagePath]);
      }
      await supabase.from('sns_posts').delete().eq('id', post.id).eq('author_id', userId);
    } catch {}
  };

  const handleReportPost = async (post: PostItem) => {
    if (post.reportedBy.includes(userId)) {
      alert('この投稿はすでに通報済みです。');
      return;
    }
    if (!window.confirm('不適切な投稿として運営へ通報しますか？（通報が5件に達すると自動削除されます）')) {
      return;
    }

    const nextReportedBy = [...post.reportedBy, userId];
    const nextReportCount = nextReportedBy.length;

    if (nextReportCount >= 5) {
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      try {
        if (post.imagePath) {
          await supabase.storage.from('blog-images').remove([post.imagePath]);
        }
        await supabase.from('sns_posts').delete().eq('id', post.id);
      } catch {}
      alert('通報が5件に達したため、この投稿は自動的に削除されました。');
    } else {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, reportedBy: nextReportedBy, reportCount: nextReportCount }
            : p
        )
      );
      try {
        await supabase
          .from('sns_posts')
          .update({
            reported_by: nextReportedBy,
            report_count: nextReportCount,
          })
          .eq('id', post.id);
      } catch {}
      alert(`通報を受け付けました（現在の通報数：${nextReportCount} / 5件）。`);
    }
  };

  const visiblePosts = posts.filter((p) => {
    if (blockedUserIds.includes(p.userId)) return false;
    if (filterType !== 'ALL' && p.postType !== filterType) return false;
    if (filterCategory !== 'ALL' && p.categoryTag !== filterCategory) return false;
    if (filterSubject !== 'ALL' && p.subject !== filterSubject) return false;
    if (searchKeyword.trim()) {
      const kw = searchKeyword.trim().toLowerCase();
      const hay = `${p.title || ''} ${p.content} ${p.userName} ${p.subject} ${p.categoryTag}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  const subjectsLabel = userSubjects.join('・');

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* 機能ブロック1：学習時間管理＆合格者平均比較（エメラルドグリーン帯） */}
      <section className="bg-white border-2 border-emerald-200 border-t-4 border-t-emerald-600 rounded-2xl overflow-visible shadow-md">
        <div className="bg-emerald-50/90 border-b border-emerald-200 px-6 py-4 rounded-t-xl flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-emerald-600 text-white">
              {userTitle}
            </span>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              {subjectsLabel}｜学習時間管理 ＆ 合格者平均比較
            </h2>
          </div>
          <div className="relative inline-block shrink-0">
            <button
              type="button"
              onMouseEnter={() => setShowStatsHelp(true)}
              onMouseLeave={() => setShowStatsHelp(false)}
              onClick={() => setShowStatsHelp(!showStatsHelp)}
              className="w-7 h-7 rounded-full bg-white hover:bg-emerald-600 hover:text-white border border-emerald-300 text-emerald-700 font-extrabold text-xs flex items-center justify-center cursor-help"
              aria-label="学習時間比較の解説"
            >
              ？
            </button>
            {showStatsHelp && (
              <div className="pointer-events-none absolute right-0 top-full mt-2 w-64 sm:w-72 p-3 rounded-xl bg-white border-2 border-emerald-300 shadow-xl text-xs text-slate-800 space-y-1 leading-relaxed z-30">
                <div className="font-extrabold text-emerald-800">💡 学習時間比較について</div>
                <p>・自習室での自動記録に加え、予備校での自習やスキマ時間の勉強も下のフォームから手入力で合算できます。</p>
                <p>・目標科目（{subjectsLabel}：合計目安 {totalTargetHours}時間）の合格者平均ペースとリアルタイムで比較できます。</p>
              </div>
            )}
          </div>
        </div>

        <div className="p-6 sm:p-7 space-y-6">
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="bg-blue-50 border-2 border-blue-200 rounded-2xl p-4">
              <div className="text-xs font-extrabold text-blue-700">あなたの累計学習時間</div>
              <div className="text-3xl font-extrabold text-slate-900 mt-1">
                {currentHours} <span className="text-sm font-bold text-slate-600">時間</span>
              </div>
              <div className="text-xs font-bold text-blue-700 mt-1">達成率 {progressPct}%</div>
            </div>

            <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-4">
              <div className="text-xs font-extrabold text-emerald-700">現時点の合格者平均ペース</div>
              <div className="text-3xl font-extrabold text-emerald-700 mt-1">
                {passerAvgCurrentHours} <span className="text-sm font-bold text-slate-600">時間</span>
              </div>
              <div className="text-xs font-bold text-slate-600 mt-1">
                差：{currentHours - passerAvgCurrentHours >= 0 ? `+${(currentHours - passerAvgCurrentHours).toFixed(1)}` : (currentHours - passerAvgCurrentHours).toFixed(1)} 時間
              </div>
            </div>

            <div className="bg-slate-100 border-2 border-slate-300 rounded-2xl p-4">
              <div className="text-xs font-extrabold text-slate-700">目標科目 合格目安ライン</div>
              <div className="text-3xl font-extrabold text-slate-900 mt-1">
                {totalTargetHours} <span className="text-sm font-bold text-slate-600">時間</span>
              </div>
              <div className="text-xs font-bold text-slate-600 mt-1">
                残り {Math.max(0, totalTargetHours - currentHours).toFixed(1)} 時間
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex justify-between text-xs font-extrabold text-slate-700">
              <span>合格目安ラインまでの進捗</span>
              <span className="text-blue-600">{progressPct}%</span>
            </div>
            <div className="w-full h-4 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <form
            onSubmit={handleManualSubmit}
            className="bg-slate-100 border border-slate-300 rounded-xl p-4 flex flex-wrap items-end gap-3"
          >
            {userSubjects.length > 1 && (
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  記録する科目
                </label>
                <select
                  value={activeSubject}
                  onChange={(e) => onSelectActiveSubject(e.target.value)}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-bold"
                >
                  {userSubjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">
                自習室以外の学習時間を追加（時間）
              </label>
              <input
                type="number"
                min={0}
                max={24}
                value={manualHours}
                onChange={(e) => setManualHours(e.target.value)}
                className="w-24 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">（分）</label>
              <input
                type="number"
                min={0}
                max={59}
                step={5}
                value={manualMins}
                onChange={(e) => setManualMins(e.target.value)}
                className="w-24 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-bold"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-xs"
            >
              ＋ 学習時間を記録する
            </button>
          </form>
        </div>
      </section>

      {/* 機能ブロック2：科目別リーダーボード（アンバー・ゴールド帯） */}
      <section className="bg-white border-2 border-amber-300 border-t-4 border-t-amber-500 rounded-2xl overflow-visible shadow-md">
        <div className="bg-amber-50/90 border-b border-amber-200 px-6 py-4 rounded-t-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-amber-500 text-white">
              RANKING
            </span>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              🏆 科目別リーダーボード
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-white border border-amber-300 p-0.5 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => setLbPeriod('WEEKLY')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  lbPeriod === 'WEEKLY'
                    ? 'bg-amber-500 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                📅 1週間（直近7日）
              </button>
              <button
                type="button"
                onClick={() => setLbPeriod('YEARLY')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  lbPeriod === 'YEARLY'
                    ? 'bg-amber-500 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                📈 本年度の累計
              </button>
            </div>

            <select
              value={lbSubject}
              onChange={(e) => setLbSubject(e.target.value)}
              className="text-xs font-extrabold bg-white border border-amber-300 rounded-xl px-3 py-2 text-slate-800"
            >
              {Object.keys(TARGET_HOURS_BY_SUBJECT).map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>

            <div className="relative inline-block shrink-0">
              <button
                type="button"
                onMouseEnter={() => setShowLbHelp(true)}
                onMouseLeave={() => setShowLbHelp(false)}
                onClick={() => setShowLbHelp(!showLbHelp)}
                className="w-7 h-7 rounded-full bg-white hover:bg-amber-500 hover:text-white border border-amber-300 text-amber-700 font-extrabold text-xs flex items-center justify-center cursor-help"
                aria-label="リーダーボードの解説"
              >
                ？
              </button>
              {showLbHelp && (
                <div className="pointer-events-none absolute right-0 top-full mt-2 w-64 sm:w-72 p-3 rounded-xl bg-white border-2 border-amber-300 shadow-xl text-xs text-slate-800 space-y-1 leading-relaxed z-30">
                  <div className="font-extrabold text-amber-900">💡 リーダーボードについて</div>
                  <p>・「1週間（直近7日）」と「本年度の累計」をトグルで切り替えて、同じ科目の受験生同士の学習時間ランキングを確認できます。</p>
                  <p>・実際に会員登録して学習時間を記録したユーザーのみが表示されます。</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {loadingLb ? (
            <div className="text-center py-6 text-xs font-bold text-slate-500">
              ランキングを集計中...
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="text-center py-8 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-500">
              「{lbSubject}」の記録ユーザーはまだいません。学習時間を記録するとランキングに表示されます！
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-600 font-extrabold">
                  <tr>
                    <th className="py-3 px-4 w-20">順位</th>
                    <th className="py-3 px-4">受験生名</th>
                    <th className="py-3 px-4">称号</th>
                    <th className="py-3 px-4 text-right">
                      {lbPeriod === 'WEEKLY' ? '直近7日間の学習時間' : '本年度累計時間'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {leaderboard.map((row, index) => {
                    const rank = index + 1;
                    return (
                      <tr
                        key={row.userId}
                        className={row.isMe ? 'bg-blue-50/80 font-extrabold' : 'bg-white'}
                      >
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                              rank === 1
                                ? 'bg-amber-400 text-amber-950'
                                : rank === 2
                                ? 'bg-slate-300 text-slate-900'
                                : rank === 3
                                ? 'bg-orange-200 text-orange-950'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {rank}位
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-900">
                          {row.name}
                          {row.isMe && (
                            <span className="ml-2 text-[11px] px-2 py-0.5 rounded bg-blue-600 text-white">
                              あなた
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-xs px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-bold">
                            🏅 {row.title}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-extrabold text-emerald-700">
                          {row.hours.toFixed(1)} 時間
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 機能ブロック3：受験生専用掲示板 ＆ 学習ブログ（インディゴ帯・タグ整理済み） */}
      <section className="bg-white border-2 border-indigo-200 border-t-4 border-t-indigo-600 rounded-2xl overflow-visible shadow-md">
        <div className="bg-indigo-50/90 border-b border-indigo-200 px-6 py-4 rounded-t-xl flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-indigo-600 text-white">
                COMMUNITY & BLOG
              </span>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                受験生専用掲示板 ＆ 学習ブログ
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              タグ検索・模試＆勉強法の画像添付・いいね・返信に対応（投稿は180日後に自動整理されます）。
            </p>
          </div>
          <div className="relative inline-block shrink-0">
            <button
              type="button"
              onMouseEnter={() => setShowBoardHelp(true)}
              onMouseLeave={() => setShowBoardHelp(false)}
              onClick={() => setShowBoardHelp(!showBoardHelp)}
              className="w-7 h-7 rounded-full bg-white hover:bg-indigo-600 hover:text-white border border-indigo-300 text-indigo-700 font-extrabold text-xs flex items-center justify-center cursor-help"
              aria-label="掲示板・ブログの解説"
            >
              ？
            </button>
            {showBoardHelp && (
              <div className="pointer-events-none absolute right-0 top-full mt-2 w-72 sm:w-80 p-3.5 rounded-xl bg-white border-2 border-indigo-300 shadow-xl text-xs text-slate-800 space-y-1 leading-relaxed z-30">
                <div className="font-extrabold text-indigo-800">💡 掲示板・ブログ機能の使い方</div>
                <p>・<strong>ひとこと掲示板</strong>と<strong>学習ブログ（タイトル＋長文）</strong>を切り替えて投稿できます。</p>
                <p>・ブログで<strong>「模試・答練」</strong>または<strong>「勉強法」</strong>タグを選ぶと画像添付欄が開きます（自動圧縮・180日後に自動削除）。</p>
                <p>・カテゴリタグ・科目タグ・キーワードで過去の勉強法や模試体験記を検索できます。</p>
              </div>
            )}
          </div>
        </div>

        <div className="p-6 sm:p-7 space-y-6">
          {/* 投稿作成フォーム */}
          <form
            onSubmit={handleCreatePost}
            className="bg-slate-50 border-2 border-slate-200 rounded-2xl p-5 space-y-4"
          >
            {/* 投稿モード切替タブ */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl bg-white border border-slate-300 p-1 text-xs font-extrabold">
                <button
                  type="button"
                  onClick={() => setPostType('X_SHORT')}
                  className={`px-3.5 py-1.5 rounded-lg transition ${
                    postType === 'X_SHORT'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  💬 ひとこと投稿（掲示板）
                </button>
                <button
                  type="button"
                  onClick={() => setPostType('BLOG')}
                  className={`px-3.5 py-1.5 rounded-lg transition ${
                    postType === 'BLOG'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  📝 学習ブログを書く（画像添付可）
                </button>
              </div>

              <span className="text-[11px] font-bold text-slate-500">
                ※投稿・画像は180日経過後に自動削除されます
              </span>
            </div>

            {/* 科目タグ ＆ カテゴリタグ選択 */}
            <div className="grid sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4">
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  科目タグ（全11科目）
                </label>
                <select
                  value={selectedSubjectTag}
                  onChange={(e) => setSelectedSubjectTag(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900"
                >
                  {Object.keys(TARGET_HOURS_BY_SUBJECT).map((subj) => (
                    <option key={subj} value={subj}>
                      #{subj}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-8">
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  カテゴリタグ（ブログで「模試・答練」「勉強法」選択時は画像添付可）
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORY_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setSelectedCategoryTag(tag)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition ${
                        selectedCategoryTag === tag
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50'
                      }`}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* ブログモード時のみタイトル欄を表示 */}
            {postType === 'BLOG' && (
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  ブログ記事タイトル
                </label>
                <input
                  type="text"
                  required
                  value={blogTitle}
                  onChange={(e) => setBlogTitle(e.target.value)}
                  placeholder="例：第2回実力判定公開模試の振り返りと理論暗記の工夫"
                  className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
                />
              </div>
            )}

            {/* 本文入力欄 */}
            <div>
              <textarea
                rows={postType === 'BLOG' ? 5 : 3}
                required
                value={postText}
                onChange={(e) => setPostText(e.target.value)}
                placeholder={
                  postType === 'BLOG'
                    ? '勉強法の工夫、ノート術、模試・答練の解き直し分析などを詳しく記録しましょう...'
                    : '今日の積み上げや学習の振り返り、相談などを共有しましょう...'
                }
                className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-indigo-600"
              />
            </div>

            {/* ブログで「模試・答練」または「勉強法」を選んだときのみ画像添付欄を表示 */}
            {canAttachImage && (
              <div className="bg-indigo-50/80 border-2 border-dashed border-indigo-300 rounded-xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-indigo-900">
                    📷 画像を添付（#{selectedCategoryTag} 限定・自動リサイズ圧縮）
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFileChange}
                    className="text-xs text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-extrabold file:bg-indigo-600 file:text-white hover:file:bg-indigo-700"
                  />
                </div>
                {imagePreviewUrl && (
                  <div className="relative inline-block">
                    <img
                      src={imagePreviewUrl}
                      alt="添付プレビュー"
                      className="max-h-48 rounded-lg border border-indigo-200 object-contain bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedImageFile(null);
                        URL.revokeObjectURL(imagePreviewUrl);
                        setImagePreviewUrl('');
                      }}
                      className="mt-1 block text-xs font-bold text-rose-600 hover:text-rose-800 underline"
                    >
                      添付を取り消す
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submittingPost}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-xs sm:text-sm shadow-xs"
              >
                {submittingPost
                  ? '投稿処理中...'
                  : postType === 'BLOG'
                  ? '📝 学習ブログを公開する'
                  : '💬 掲示板に投稿する'}
              </button>
            </div>
          </form>

          {/* 絞り込み ＆ キーワード検索バー */}
          <div className="bg-slate-100 border border-slate-300 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5 text-xs font-extrabold">
                {[
                  { id: 'ALL', label: 'すべて表示' },
                  { id: 'BLOG', label: '📝 学習ブログのみ' },
                  { id: 'X_SHORT', label: '💬 ひとことのみ' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFilterType(t.id as any)}
                    className={`px-3 py-1.5 rounded-lg border transition ${
                      filterType === t.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="text-xs font-extrabold bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800"
                >
                  <option value="ALL">全カテゴリタグ</option>
                  {CATEGORY_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      #{tag}
                    </option>
                  ))}
                </select>

                <select
                  value={filterSubject}
                  onChange={(e) => setFilterSubject(e.target.value)}
                  className="text-xs font-extrabold bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800"
                >
                  <option value="ALL">全科目タグ</option>
                  {Object.keys(TARGET_HOURS_BY_SUBJECT).map((subj) => (
                    <option key={subj} value={subj}>
                      #{subj}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="🔍 キーワード検索（例：理論暗記、模試、計算ミス、ノート術...）"
              className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-900"
            />
          </div>

          {/* 投稿タイムライン一覧 */}
          {loadingPosts ? (
            <div className="text-center py-6 text-xs font-bold text-slate-500">
              投稿を読み込み中...
            </div>
          ) : visiblePosts.length === 0 ? (
            <div className="text-center py-8 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-500">
              条件に一致する投稿はまだありません。最初の学習記録やブログを投稿してみましょう！
            </div>
          ) : (
            <div className="space-y-4 pt-1">
              {visiblePosts.map((post) => {
                const isMine = post.userId === userId;
                const isLiked = post.likedBy.includes(userId);
                const isReplyOpen = openReplyPostId === post.id;

                return (
                  <article
                    key={post.id}
                    className={`border-2 rounded-2xl p-5 space-y-3 ${
                      post.postType === 'BLOG'
                        ? 'border-indigo-300 bg-indigo-50/30'
                        : isMine
                        ? 'border-blue-200 bg-blue-50/30'
                        : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    {/* 投稿ヘッダー（投稿者・タグ・日時） */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {post.postType === 'BLOG' && (
                          <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded bg-indigo-600 text-white">
                            📝 ブログ
                          </span>
                        )}
                        <span className="font-extrabold text-sm text-slate-900">
                          {post.userName}
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                          {post.userTitle}
                        </span>
                        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-blue-600 text-white">
                          #{post.subject}
                        </span>
                        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
                          #{post.categoryTag}
                        </span>
                      </div>
                      <span className="text-xs font-medium text-slate-500">{post.createdAt}</span>
                    </div>

                    {/* ブログタイトル */}
                    {post.postType === 'BLOG' && post.title && (
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 border-b border-indigo-200 pb-2">
                        {post.title}
                      </h3>
                    )}

                    {/* 本文 */}
                    <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap bg-white border border-slate-200 rounded-xl p-3.5">
                      {post.content}
                    </p>

                    {/* 添付画像 */}
                    {post.imageUrl && (
                      <div className="pt-1">
                        <a
                          href={post.imageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="クリックで拡大表示"
                        >
                          <img
                            src={post.imageUrl}
                            alt={post.title || '添付画像'}
                            className="max-h-80 rounded-xl border border-slate-300 object-contain bg-white shadow-2xs"
                          />
                        </a>
                      </div>
                    )}

                    {/* アクションバー（いいね・返信・削除・通報・ブロック） */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleLike(post)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition flex items-center gap-1 ${
                            isLiked
                              ? 'bg-rose-50 border-rose-300 text-rose-600'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span>{isLiked ? '❤️' : '🤍'}</span>
                          <span>いいね {post.likesCount}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setOpenReplyPostId(isReplyOpen ? null : post.id)
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-extrabold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 transition"
                        >
                          💬 返信（{post.replies.length}）
                        </button>
                      </div>

                      <div className="flex items-center gap-3">
                        {isMine ? (
                          <button
                            type="button"
                            onClick={() => handleDeletePost(post)}
                            className="text-xs font-extrabold text-rose-600 hover:text-rose-800 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg"
                          >
                            🗑️ 削除する
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleReportPost(post)}
                              className="text-xs font-bold text-amber-700 hover:text-amber-900 underline"
                            >
                              🚨 通報する
                            </button>
                            <button
                              type="button"
                              onClick={() => onBlockUser(post.userId)}
                              className="text-xs text-slate-500 hover:text-slate-800 underline"
                            >
                              ブロック
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* 返信一覧 ＆ 返信入力フォーム */}
                    {(isReplyOpen || post.replies.length > 0) && (
                      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5 mt-2">
                        {post.replies.map((rep) => (
                          <div
                            key={rep.id}
                            className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-extrabold text-slate-900">
                                ↳ {rep.authorName}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] text-slate-400">
                                  {rep.createdAt}
                                </span>
                                {rep.authorId === userId && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteReply(post, rep.id)}
                                    className="text-[11px] font-bold text-rose-600 hover:underline"
                                  >
                                    削除
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-slate-700 whitespace-pre-wrap">{rep.content}</p>
                          </div>
                        ))}

                        {isReplyOpen && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="text"
                              value={replyInputs[post.id] || ''}
                              onChange={(e) =>
                                setReplyInputs((prev) => ({
                                  ...prev,
                                  [post.id]: e.target.value,
                                }))
                              }
                              placeholder="応援コメントや質問を入力..."
                              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddReply(post)}
                              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs shrink-0"
                            >
                              返信する
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
