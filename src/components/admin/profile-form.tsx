"use client";

import { Camera, Eye, EyeOff, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";

import { changeMyEmail, changeMyPassword, saveMyAvatar, saveMyProfile } from "@/actions/profile-admin";
import { AVATAR_TYPES, formatPhoneBr, roleLabel } from "@/core/admin/profile";
import { initialOf } from "@/core/admin/avatar";
import type { AdminRole } from "@/core/schemas/common";
import { SafeImage } from "@/components/ui/safe-image";
import { uploadImage } from "@/lib/upload-image";

import { showAdminToast } from "./admin-toaster";

const input =
  "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#FF5A1F] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/20 disabled:bg-slate-50 disabled:text-slate-500";
const primaryButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-5 text-sm font-bold text-white transition hover:bg-[#E04812] disabled:opacity-60";

type Errors = Record<string, string[] | undefined>;

function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      {description ? <p className="mt-0.5 text-sm text-slate-500">{description}</p> : null}
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
}

function Field({ label, htmlFor, error, hint, children }: { label: string; htmlFor: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-slate-700">
        {label}
      </label>
      {children}
      {hint && !error ? <p className="text-xs text-slate-500">{hint}</p> : null}
      {error ? <p className="text-xs font-medium text-red-600">{error}</p> : null}
    </div>
  );
}

/** Campo de senha com o olho para mostrar/ocultar. */
function PasswordField({ id, label, value, onChange, error, autoComplete, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; autoComplete: string; hint?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint}>
      <div className="relative">
        <input id={id} type={visible ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} className={`${input} pr-11`} />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={`Mostrar ou ocultar ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </Field>
  );
}

export type ProfileFormData = { name: string; email: string; phone: string | null; avatarUrl: string | null; role: AdminRole; storeName: string };

export function ProfileForm({ profile }: { profile: ProfileFormData }) {
  const router = useRouter();

  /* ---- Card 1: foto, nome e telefone ---- */
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(formatPhoneBr(profile.phone));
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [profileErrors, setProfileErrors] = useState<Errors>({});
  const [photoBusy, setPhotoBusy] = useState(false);
  const [savingProfile, startProfile] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  async function pickPhoto(file: File) {
    setPhotoBusy(true);
    try {
      const url = await uploadImage(file, "avatar");
      const result = await saveMyAvatar({ url });
      if (!result.ok) throw new Error(result.error);
      setAvatarUrl(url);
      showAdminToast("Foto de perfil atualizada.");
      router.refresh();
    } catch (error) {
      showAdminToast(error instanceof Error ? error.message : "Não foi possível enviar a foto.", "error");
    } finally {
      setPhotoBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    try {
      const result = await saveMyAvatar({ url: null });
      if (!result.ok) throw new Error(result.error);
      setAvatarUrl(null);
      showAdminToast("Foto removida.");
      router.refresh();
    } catch (error) {
      showAdminToast(error instanceof Error ? error.message : "Não foi possível remover a foto.", "error");
    } finally {
      setPhotoBusy(false);
    }
  }

  function saveProfile() {
    setProfileErrors({});
    startProfile(async () => {
      const result = await saveMyProfile({ name, phone });
      if (!result.ok) {
        setProfileErrors(result.fieldErrors ?? {});
        showAdminToast(result.error, "error");
        return; // os campos continuam como o usuário digitou
      }
      showAdminToast("Perfil salvo.");
      router.refresh();
    });
  }

  /* ---- Card 2: senha e e-mail ---- */
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<Errors>({});
  const [savingPassword, startPassword] = useTransition();

  function savePassword() {
    setPasswordErrors({});
    startPassword(async () => {
      const result = await changeMyPassword({ currentPassword, newPassword, confirmPassword });
      if (!result.ok) {
        setPasswordErrors(result.fieldErrors ?? { currentPassword: [result.error] });
        showAdminToast(result.error, "error");
        return; // em erro NADA é apagado
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showAdminToast("Senha alterada. Os outros aparelhos foram desconectados.");
    });
  }

  const [editingEmail, setEditingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailErrors, setEmailErrors] = useState<Errors>({});
  const [currentEmail, setCurrentEmail] = useState(profile.email);
  const [savingEmail, startEmail] = useTransition();

  function saveEmail() {
    setEmailErrors({});
    startEmail(async () => {
      const result = await changeMyEmail({ newEmail, currentPassword: emailPassword });
      if (!result.ok) {
        setEmailErrors(result.fieldErrors ?? { newEmail: [result.error] });
        showAdminToast(result.error, "error");
        return;
      }
      setCurrentEmail(newEmail.trim().toLowerCase());
      setEditingEmail(false);
      setNewEmail("");
      setEmailPassword("");
      showAdminToast("E-mail de acesso atualizado.");
    });
  }

  const first = (errors: Errors, key: string) => errors[key]?.[0];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <Card title="Dados pessoais" description="Como você aparece para a equipe no painel.">
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative h-24 w-24 shrink-0">
            {avatarUrl ? (
              <SafeImage
                src={avatarUrl}
                alt="Sua foto de perfil"
                width={96}
                height={96}
                className="h-24 w-24 rounded-full border border-slate-200 object-cover"
                fallback={<InitialCircle name={name} />}
              />
            ) : (
              <InitialCircle name={name} />
            )}
            {photoBusy ? (
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 text-white">
                <Loader2 className="h-5 w-5 animate-spin" />
              </span>
            ) : null}
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={photoBusy}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                <Camera className="h-4 w-4" /> Alterar foto
              </button>
              {avatarUrl ? (
                <button
                  type="button"
                  onClick={removePhoto}
                  disabled={photoBusy}
                  className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" /> Remover foto
                </button>
              ) : null}
            </div>
            <p className="text-xs text-slate-500">PNG, JPG ou WebP, até 2MB.</p>
            <input
              ref={fileRef}
              type="file"
              accept={AVATAR_TYPES.join(",")}
              className="hidden"
              data-testid="avatar-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void pickPhoto(file);
              }}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome completo" htmlFor="profile-name" error={first(profileErrors, "name")}>
            <input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required className={input} aria-invalid={first(profileErrors, "name") ? true : undefined} />
          </Field>
          <Field label="Telefone / WhatsApp" htmlFor="profile-phone" error={first(profileErrors, "phone")} hint="Opcional.">
            <input
              id="profile-phone"
              value={phone}
              onChange={(e) => setPhone(formatPhoneBr(e.target.value))}
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="(44) 99999-9999"
              className={input}
              aria-invalid={first(profileErrors, "phone") ? true : undefined}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span data-testid="role-badge" className="rounded-full bg-slate-900 px-3 py-1 text-xs font-bold text-white">
            {roleLabel(profile.role)}
          </span>
          {profile.storeName ? <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600">{profile.storeName}</span> : null}
          <span className="text-xs text-slate-400">O cargo e a loja só são alterados pelo proprietário.</span>
        </div>

        <div>
          <button type="button" onClick={saveProfile} disabled={savingProfile} className={primaryButton}>
            {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Salvar alterações
          </button>
        </div>
      </Card>

      <Card title="E-mail de acesso e segurança" description="Troque o e-mail ou a senha. Pedimos a senha atual para confirmar.">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">E-mail de acesso</p>
              <p data-testid="current-email" className="truncate text-sm font-semibold text-slate-900">
                {currentEmail}
              </p>
            </div>
            {!editingEmail ? (
              <button type="button" onClick={() => setEditingEmail(true)} className="text-sm font-semibold text-[#E04812] hover:underline">
                Alterar e-mail
              </button>
            ) : null}
          </div>

          {editingEmail ? (
            <div className="space-y-4 rounded-xl border border-slate-200 p-4">
              <Field label="Novo e-mail" htmlFor="new-email" error={first(emailErrors, "newEmail")}>
                <input id="new-email" type="email" inputMode="email" autoComplete="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className={input} />
              </Field>
              <PasswordField id="email-password" label="Senha atual" value={emailPassword} onChange={setEmailPassword} autoComplete="current-password" error={first(emailErrors, "currentPassword")} />
              <div className="flex gap-2">
                <button type="button" onClick={saveEmail} disabled={savingEmail} className={primaryButton}>
                  {savingEmail ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Salvar e-mail
                </button>
                <button type="button" onClick={() => setEditingEmail(false)} className="h-11 rounded-xl px-4 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                  Cancelar
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="space-y-4 border-t border-slate-100 pt-4">
          <h3 className="text-sm font-bold text-slate-900">Alterar senha</h3>
          <PasswordField id="current-password" label="Senha atual" value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" error={first(passwordErrors, "currentPassword")} />
          <div className="grid gap-4 sm:grid-cols-2">
            <PasswordField id="new-password" label="Nova senha" value={newPassword} onChange={setNewPassword} autoComplete="new-password" error={first(passwordErrors, "newPassword")} hint="Mínimo de 8 caracteres." />
            <PasswordField id="confirm-password" label="Confirmar nova senha" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" error={first(passwordErrors, "confirmPassword")} />
          </div>
          <button type="button" onClick={savePassword} disabled={savingPassword} className={primaryButton}>
            {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Alterar senha
          </button>
        </div>
      </Card>
    </div>
  );
}

function InitialCircle({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      data-testid="profile-initial"
      className="flex h-24 w-24 items-center justify-center rounded-full bg-[#121417] text-3xl font-extrabold text-white"
    >
      {initialOf(name, "A")}
    </span>
  );
}
