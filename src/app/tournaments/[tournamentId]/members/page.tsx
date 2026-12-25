"use client";

import { useCallback, useEffect, useState, use } from "react";
import { AuthGate } from "@/components/AuthGate";
import { PageHeader } from "@/components/PageHeader";
import { canManageMembers, findParticipant, updateTournamentParticipantPermissions } from "@/lib/tournamentPermissions";
import { getTournament, getTournamentParticipants, updateTournamentParticipantPaymentStatus } from "@/lib/tournaments";
import type { Tournament, TournamentParticipant, TournamentPaymentStatus, TournamentRole } from "@/types";

export default function TournamentMembersPage(props: { params: Promise<{ tournamentId: string }> }) {
  const params = use(props.params);
  return (
    <AuthGate>
      {(user) => <TournamentMembers tournamentId={params.tournamentId} userId={user.uid} />}
    </AuthGate>
  );
}

function TournamentMembers({ tournamentId, userId }: { tournamentId: string; userId: string }) {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [participants, setParticipants] = useState<TournamentParticipant[]>([]);
  const [message, setMessage] = useState("読み込み中です。");
  const requester = tournament ? findParticipant(participants, userId, tournament.ownerId) : null;
  const canManage = canManageMembers(requester);

  const load = useCallback(async () => {
    const [nextTournament, nextParticipants] = await Promise.all([getTournament(tournamentId), getTournamentParticipants(tournamentId)]);
    setTournament(nextTournament);
    setParticipants(nextParticipants);
    setMessage(nextTournament ? "" : "大会が見つかりません。");
  }, [tournamentId]);

  useEffect(() => {
    load().catch((error) => setMessage(error instanceof Error ? error.message : "参加者管理を読み込めませんでした。"));
  }, [load]);

  async function updateParticipant(participant: TournamentParticipant, patch: Partial<Pick<TournamentParticipant, "role" | "canViewExactLocation" | "canViewPrivateCatchDetails" | "canApproveEntries">>) {
    if (!requester) return;
    try {
      await updateTournamentParticipantPermissions(requester, participant, {
        role: patch.role ?? participant.role,
        canViewExactLocation: patch.canViewExactLocation ?? participant.canViewExactLocation,
        canViewPrivateCatchDetails: patch.canViewPrivateCatchDetails ?? participant.canViewPrivateCatchDetails,
        canApproveEntries: patch.canApproveEntries ?? participant.canApproveEntries
      });
      await load();
      setMessage("権限を更新しました。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "権限を更新できませんでした。");
    }
  }

  async function updatePaymentStatus(participant: TournamentParticipant, paymentStatus: TournamentPaymentStatus) {
    try {
      await updateTournamentParticipantPaymentStatus(participant.id, paymentStatus);
      await load();
      setMessage("支払い状態を更新しました。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "支払い状態を更新できませんでした。");
    }
  }

  if (tournament && !canManage) {
    return (
      <>
        <PageHeader title="参加者管理" actionHref={`/tournaments/${tournamentId}`} actionLabel="詳細" />
        <main className="mx-auto max-w-xl px-4 py-5">
          <p className="rounded bg-white p-4 text-sm font-bold text-slate-700 shadow-soft">主催者または管理者のみアクセスできます。</p>
        </main>
      </>
    );
  }

  return (
    <>
      <PageHeader title="参加者管理" actionHref={`/tournaments/${tournamentId}`} actionLabel="詳細" />
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-5">
        {message ? <p className="rounded bg-white p-4 text-sm font-bold text-slate-700 shadow-soft">{message}</p> : null}
        {tournament ? <h1 className="text-2xl font-black">{tournament.name} 参加者管理</h1> : null}
        {tournament?.requiresParticipantInfo ? (
          <p className="rounded border border-orange-100 bg-orange-50 p-3 text-sm font-bold leading-6 text-slate-700">
            この大会は参加者情報の入力を求めています。氏名・住所・年齢・性別・電話番号・非常連絡先は賞品発送や安全管理のための管理情報です。
          </p>
        ) : null}
        <div className="grid gap-3">
          {participants.map((participant) => {
            const locked = participant.role === "owner";
            return (
              <article key={participant.id} className="rounded border border-teal-100 bg-white p-4 shadow-soft">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-lg font-black">{participant.userName}</h2>
                    <p className="text-xs font-bold text-slate-500">{participant.email ?? "メール未取得"}</p>
                    <p className="mt-1 text-xs font-bold text-slate-500">参加日: {formatDate(participant.joinedAt)}</p>
                  </div>
                  <label className="block min-w-40">
                    <span className="flex items-center gap-1 text-xs font-black text-slate-600">
                      権限
                      <HelpButton title="権限" body={permissionHelp.role} />
                    </span>
                    <select
                      disabled={locked}
                      value={participant.role}
                      onChange={(event) => updateParticipant(participant, { role: event.target.value as TournamentRole })}
                      className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-sm font-bold disabled:opacity-50"
                    >
                      {participant.role === "owner" ? <option value="owner">{getTournamentRoleLabel("owner")}</option> : null}
                      <option value="admin">{getTournamentRoleLabel("admin")}</option>
                      <option value="subAdmin">{getTournamentRoleLabel("subAdmin")}</option>
                      <option value="participant">{getTournamentRoleLabel("participant")}</option>
                      <option value="viewer">{getTournamentRoleLabel("viewer")}</option>
                    </select>
                  </label>
                </div>
                <div className="mt-3 grid gap-2 text-sm font-bold text-slate-700 sm:grid-cols-3">
                  <Toggle label="正確位置マップ" help={permissionHelp.canViewExactLocation} checked={participant.canViewExactLocation} disabled={locked} onChange={(value) => updateParticipant(participant, { canViewExactLocation: value })} />
                  <Toggle label="詳細釣果情報" help={permissionHelp.canViewPrivateCatchDetails} checked={participant.canViewPrivateCatchDetails} disabled={locked} onChange={(value) => updateParticipant(participant, { canViewPrivateCatchDetails: value })} />
                  <Toggle label="承認/却下" help={permissionHelp.canApproveEntries} checked={participant.canApproveEntries} disabled={locked} onChange={(value) => updateParticipant(participant, { canApproveEntries: value })} />
                </div>
                {tournament?.entryFeeEnabled ? <PaymentStatusControl participant={participant} disabled={locked} onChange={(status) => updatePaymentStatus(participant, status)} /> : null}
                {tournament?.requiresParticipantInfo ? <SafetyInfoView participant={participant} /> : null}
              </article>
            );
          })}
        </div>
      </main>
    </>
  );
}

function PaymentStatusControl({ participant, disabled, onChange }: { participant: TournamentParticipant; disabled: boolean; onChange: (status: TournamentPaymentStatus) => void }) {
  return (
    <div className="mt-3 rounded border border-orange-100 bg-orange-50 p-3 text-sm font-bold leading-6 text-slate-700">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-1 text-xs font-black text-coral">
            参加費
            <HelpButton title="参加費の支払い状態" body={permissionHelp.paymentStatus} />
          </p>
          <p>支払い状態: {getPaymentStatusLabel(participant.paymentStatus)}</p>
          {participant.paymentConfirmedAt ? <p className="text-xs text-slate-500">確認日時: {formatDate(participant.paymentConfirmedAt)}</p> : null}
        </div>
        <select
          disabled={disabled}
          value={participant.paymentStatus}
          onChange={(event) => onChange(event.target.value as TournamentPaymentStatus)}
          className="rounded border border-orange-200 bg-white p-2 text-sm font-bold disabled:opacity-50"
        >
          <option value="unpaid">未確認</option>
          <option value="paid">支払い確認済み</option>
          <option value="waived">免除</option>
          <option value="notRequired">不要</option>
        </select>
      </div>
    </div>
  );
}

function SafetyInfoView({ participant }: { participant: TournamentParticipant }) {
  const info = participant.safetyInfo;
  if (!info) {
    return <p className="mt-3 rounded bg-yellow-50 p-3 text-xs font-bold text-yellow-800">参加者情報は未入力です。</p>;
  }
  return (
    <div className="mt-3 rounded bg-foam p-3 text-sm font-bold leading-6 text-slate-700">
      <p className="text-xs font-black text-slate-500">参加者情報</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <p><span className="text-xs text-slate-500">氏名:</span> {info.fullName || "未入力"}</p>
        <p><span className="text-xs text-slate-500">年齢:</span> {info.age == null ? "未入力" : `${info.age}歳`}</p>
        <p><span className="text-xs text-slate-500">性別:</span> {getGenderLabel(info.gender)}</p>
        <p><span className="text-xs text-slate-500">電話番号:</span> {info.phoneNumber || "未入力"}</p>
        <p className="sm:col-span-2"><span className="text-xs text-slate-500">非常連絡先(万一の際連絡の取れる連絡先):</span> {info.emergencyContact || "未入力"}</p>
        <p className="sm:col-span-2"><span className="text-xs text-slate-500">住所:</span> {info.address || "未入力"}</p>
      </div>
      {participant.safetyInfoSubmittedAt ? <p className="mt-2 text-xs text-slate-500">入力日時: {formatDate(participant.safetyInfoSubmittedAt)}</p> : null}
    </div>
  );
}

function getGenderLabel(value: TournamentParticipant["safetyInfo"] extends infer T ? T extends { gender: infer G } ? G : never : never) {
  if (value === "male") return "男性";
  if (value === "female") return "女性";
  if (value === "other") return "その他";
  return "回答しない";
}

function getPaymentStatusLabel(status: TournamentPaymentStatus) {
  if (status === "paid") return "支払い確認済み";
  if (status === "waived") return "免除";
  if (status === "unpaid") return "未確認";
  return "不要";
}

function Toggle({ label, help, checked, disabled, onChange }: { label: string; help: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded bg-foam p-3">
      <span className="flex items-center gap-1">
        {label}
        <HelpButton title={label} body={help} />
      </span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="h-5 w-5" aria-label={label} />
    </div>
  );
}

function HelpButton({ title, body }: { title: string; body: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-teal-100 bg-white text-[11px] font-black text-water shadow-sm"
        aria-label={`${title}の説明を見る`}
      >
        ?
      </button>
      {open ? <HelpDialog title={title} body={body} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function HelpDialog({ title, body, onClose }: { title: string; body: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 px-4 py-5 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="permission-help-title">
      <div className="w-full max-w-md rounded bg-white p-5 shadow-soft">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black text-water">項目説明</p>
            <h2 id="permission-help-title" className="mt-1 text-xl font-black text-ink">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-full border border-slate-200 px-3 py-1 text-sm font-black text-slate-600">閉じる</button>
        </div>
        <p className="mt-4 whitespace-pre-line text-sm font-bold leading-7 text-slate-700">{body}</p>
      </div>
    </div>
  );
}

const permissionHelp = {
  role: "参加者の基本的な立場です。\n主催者は大会作成者で、原則変更できません。管理者・副管理者は大会運営を補助できます。参加者は通常参加、閲覧のみは投稿せず閲覧だけできるユーザーです。",
  canViewExactLocation: "オンにすると、その参加者は大会釣果ポイントマップで正確な釣果位置を確認できます。\n釣り場保護のため、信頼できる運営メンバーや許可ユーザーだけに付与する想定です。",
  canViewPrivateCatchDetails: "オンにすると、通常参加者には伏せる詳細情報を確認できます。\n例: 正確な緯度経度、位置情報の取得状況、承認状態など、大会運営の確認に必要な情報です。",
  canApproveEntries: "オンにすると、大会投稿を承認または却下できます。\n承認された投稿だけが大会ランキングに反映されるため、運営メンバー向けの重要な権限です。",
  paymentStatus: "有料大会で参加費の確認状態を管理します。\n未確認の参加者は大会投稿できない設計です。入金確認後に「支払い確認済み」、主催者判断で無料参加にする場合は「免除」を選びます。"
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function getTournamentRoleLabel(role: TournamentRole) {
  if (role === "owner") return "主催者";
  if (role === "admin") return "管理者";
  if (role === "subAdmin") return "副管理者";
  if (role === "viewer") return "閲覧のみ";
  return "参加者";
}
