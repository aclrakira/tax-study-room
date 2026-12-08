import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const resendApiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.NOTIFY_FROM_EMAIL || 'onboarding@resend.dev';

  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ ok: false, error: 'Supabase環境変数が未設定です' }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  // 日本時間（JST）の今日の日付を取得
  const jstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const yyyy = jstNow.getUTCFullYear();
  const mm = pad2(jstNow.getUTCMonth() + 1);
  const dd = pad2(jstNow.getUTCDate());
  const todayStr = `${yyyy}-${mm}-${dd}`;

  // 1. 本日すでに配信済みかチェック（1日1回だけ実行）
  const { data: alreadyLog } = await supabase
    .from('daily_notification_logs')
    .select('sent_date')
    .eq('sent_date', todayStr)
    .maybeSingle();

  if (alreadyLog) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      message: `本日（${todayStr}）分はすでに配信済みです。`,
    });
  }

  // 2. 本日のコアタイム（20時・21時・22時）のうち最もエントリーが多い枠を集計
  const candidateHours = [20, 21, 22];
  let bestHour = 21;
  let bestCount = 0;

  for (const h of candidateHours) {
    const slotTag = `SLOT:${todayStr}T${pad2(h)}:00`;
    const { data: rooms } = await supabase
      .from('study_rooms')
      .select('id')
      .eq('room_type', 'RANDOM')
      .eq('chat_theme', slotTag)
      .neq('status', 'FINISHED');

    const roomIds = (rooms || []).map((r: any) => r.id);
    if (roomIds.length > 0) {
      const { data: parts } = await supabase
        .from('room_participants')
        .select('user_id')
        .in('room_id', roomIds)
        .eq('is_active', true);

      const uniqueCount = new Set((parts || []).map((p: any) => p.user_id)).size;
      if (uniqueCount > bestCount) {
        bestCount = uniqueCount;
        bestHour = h;
      }
    }
  }

  // 3. 会員のメールアドレス一覧を取得
  const { data: users } = await supabase
    .from('user_profiles')
    .select('email')
    .not('email', 'is', null);

  const emails = Array.from(
    new Set(
      (users || [])
        .map((u: any) => (u.email || '').trim())
        .filter((e: string) => e.includes('@'))
    )
  );

  const subjectText = `本日${bestHour}時からの入室者${bestCount}名！あなたも入室しよう！`;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://tax-study-room.vercel.app';

  // 先に本日の配信ロックを記録（多重送信防止）
  await supabase.from('daily_notification_logs').insert({
    sent_date: todayStr,
    target_hour: bestHour,
    entrant_count: bestCount,
    sent_count: emails.length,
  });

  if (!resendApiKey) {
    return NextResponse.json({
      ok: true,
      dryRun: true,
      subject: subjectText,
      targetRecipients: emails.length,
      note: 'Vercelの環境変数に RESEND_API_KEY を設定すると実メール送信が有効になります。',
    });
  }

  // Resend API で一斉配信（Bccでプライバシー保護）
  const htmlBody = `
    <div style="font-family: sans-serif; line-height: 1.7; color: #1e293b;">
      <h2 style="color: #1d4ed8;">📚 3人1組オンライン自習室</h2>
      <p style="font-size: 16px; font-weight: bold;">${subjectText}</p>
      <p>毎時00分スタート・50分集中自習のコアタイムがまもなく始まります。<br/>
      ロビーからワンクリックでエントリーし、今日の学習目標を宣言しましょう！</p>
      <p style="margin-top: 20px;">
        <a href="${appUrl}" style="display: inline-block; padding: 12px 24px; background-color: #2563eb; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold;">
          自習室ロビーを開く
        </a>
      </p>
    </div>
  `;

  if (emails.length > 0) {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: fromEmail,
        bcc: emails,
        subject: subjectText,
        html: htmlBody,
      }),
    });
  }

  return NextResponse.json({
    ok: true,
    sentDate: todayStr,
    subject: subjectText,
    recipientCount: emails.length,
  });
}
